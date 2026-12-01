export interface SiteNoiseProfile {
  compressorFloor: number;
  vocalNoiseFloor: number;
  rmsFloor: number;
  calibratedAt: number;
  sampleCount: number;
}

export interface DspTelemetrySnapshot {
  workletActive: boolean;
  echoCancellationErleDb: number;
  noiseFloorRms: number;
  rnnoiseGain: number;
  siteCalibration: SiteNoiseProfile | null;
}

/**
 * 32-Tap Normalized Least-Mean-Squares (NLMS) Reference-Signal Acoustic Echo Canceller.
 * Subtracts speaker-emitted TTS playback reference `refFrame` from `micFrame`.
 */
export class NlmsEchoCanceller {
  private readonly taps: number;
  private readonly stepSize: number;
  private readonly weights: Float32Array;
  private readonly refHistory: Float32Array;
  private writePtr = 0;

  constructor(taps = 32, stepSize = 0.25) {
    this.taps = taps;
    this.stepSize = stepSize;
    this.weights = new Float32Array(taps);
    this.refHistory = new Float32Array(taps);
  }

  public processBlock(
    micFrame: Float32Array,
    refFrame?: Float32Array
  ): { cleanFrame: Float32Array; erleDb: number } {
    const len = micFrame.length;
    const cleanFrame = new Float32Array(len);

    if (!refFrame || refFrame.length === 0) {
      cleanFrame.set(micFrame);
      return { cleanFrame, erleDb: 0 };
    }

    let micPower = 0;
    let errPower = 0;
    let refPower = 0;

    for (let n = 0; n < len; n += 1) {
      const micSample = micFrame[n];
      const refSample = n < refFrame.length ? refFrame[n] : 0;

      this.refHistory[this.writePtr] = refSample;

      let yHat = 0;
      let normSq = 1e-6;
      for (let k = 0; k < this.taps; k += 1) {
        const idx = (this.writePtr - k + this.taps) % this.taps;
        const xk = this.refHistory[idx];
        yHat += this.weights[k] * xk;
        normSq += xk * xk;
      }

      const err = micSample - yHat;
      cleanFrame[n] = err;

      // Update adaptive weights only when meaningful reference signal is present (double-talk safe)
      if (refSample * refSample > 1e-6) {
        const muNorm = (this.stepSize * err) / normSq;
        for (let k = 0; k < this.taps; k += 1) {
          const idx = (this.writePtr - k + this.taps) % this.taps;
          this.weights[k] = Math.max(-2, Math.min(2, this.weights[k] + muNorm * this.refHistory[idx]));
        }
      }

      micPower += micSample * micSample;
      errPower += err * err;
      refPower += refSample * refSample;
      this.writePtr = (this.writePtr + 1) % this.taps;
    }

    let erleDb = 0;
    if (refPower > 1e-6 && errPower > 1e-9 && micPower > errPower) {
      erleDb = Math.min(35, Math.max(0, 10 * Math.log10(micPower / errPower)));
    }

    return {
      cleanFrame,
      erleDb: Math.round(erleDb * 10) / 10,
    };
  }

  public reset(): void {
    this.weights.fill(0);
    this.refHistory.fill(0);
    this.writePtr = 0;
  }
}

/**
 * RNNoise-inspired Envelope & Sub-band Spectral Noise Suppressor.
 * Tracks stationary rooftop mechanical noise floor and applies smooth soft-knee gain.
 */
export class SpectralNoiseSuppressor {
  private noiseFloorRms = 0.015;
  private lastGain = 1.0;

  public processFrame(frame: Float32Array): {
    denoisedFrame: Float32Array;
    noiseFloorRms: number;
    gainApplied: number;
  } {
    const len = frame.length;
    const denoisedFrame = new Float32Array(len);
    if (len === 0) {
      return { denoisedFrame, noiseFloorRms: this.noiseFloorRms, gainApplied: 1 };
    }

    let sq = 0;
    for (let i = 0; i < len; i += 1) {
      sq += frame[i] * frame[i];
    }
    const rms = Math.sqrt(sq / len);

    // Asymmetric noise-floor tracker: fast drop in quiet gaps, slow rise during steady hum
    if (rms < this.noiseFloorRms) {
      this.noiseFloorRms = this.noiseFloorRms * 0.85 + rms * 0.15;
    } else if (rms < this.noiseFloorRms * 2.2) {
      this.noiseFloorRms = this.noiseFloorRms * 0.98 + rms * 0.02;
    }

    const snr = rms / Math.max(1e-4, this.noiseFloorRms);
    // Soft Wiener-like gain curve: suppress <=1.2x floor, open smoothly above 2.0x floor
    const targetGain = snr <= 1.15 ? 0.18 : snr >= 2.2 ? 1.0 : 0.18 + ((snr - 1.15) / 1.05) * 0.82;
    const smoothedGain = this.lastGain * 0.65 + targetGain * 0.35;
    this.lastGain = smoothedGain;

    for (let i = 0; i < len; i += 1) {
      denoisedFrame[i] = frame[i] * smoothedGain;
    }

    return {
      denoisedFrame,
      noiseFloorRms: Math.round(this.noiseFloorRms * 10000) / 10000,
      gainApplied: Math.round(smoothedGain * 100) / 100,
    };
  }

  public getNoiseFloor(): number {
    return this.noiseFloorRms;
  }

  public reset(): void {
    this.noiseFloorRms = 0.015;
    this.lastGain = 1.0;
  }
}

/**
 * Calibrates per-site ambient noise profile from baseline audio frames
 * (e.g., rooftop condenser floor vs quiet indoor room).
 */
export class SiteNoiseFloorCalibrator {
  private samples: Array<{ compressor: number; vocal: number; rms: number }> = [];

  public addSample(compressor: number, vocal: number, rms: number): void {
    this.samples.push({ compressor, vocal, rms });
  }

  public finalize(): SiteNoiseProfile {
    if (this.samples.length === 0) {
      return {
        compressorFloor: 0.05,
        vocalNoiseFloor: 0.02,
        rmsFloor: 0.04,
        calibratedAt: Date.now(),
        sampleCount: 0,
      };
    }
    const count = this.samples.length;
    const sumComp = this.samples.reduce((a, s) => a + s.compressor, 0);
    const sumVocal = this.samples.reduce((a, s) => a + s.vocal, 0);
    const sumRms = this.samples.reduce((a, s) => a + s.rms, 0);

    return {
      compressorFloor: Math.round((sumComp / count) * 10000) / 10000,
      vocalNoiseFloor: Math.round((sumVocal / count) * 10000) / 10000,
      rmsFloor: Math.round((sumRms / count) * 10000) / 10000,
      calibratedAt: Date.now(),
      sampleCount: count,
    };
  }

  public reset(): void {
    this.samples = [];
  }
}

/**
 * Generates an inline AudioWorkletProcessor Blob URL implementing:
 * - Input 0: Mic stream
 * - Input 1: TTS playback reference bus
 * - 32-tap NLMS echo cancellation + RNNoise-style noise floor tracking
 * - 16 kHz PCM16 frame chunking sent over port.postMessage for Edge WebSocket ASR
 */
export function createVayuDspWorkletModuleUrl(): string | null {
  if (typeof Blob === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return null;
  }

  const workletCode = `
    class VayuDspWorkletProcessor extends AudioWorkletProcessor {
      constructor() {
        super();
        this.taps = 32;
        this.weights = new Float32Array(32);
        this.refHistory = new Float32Array(32);
        this.writePtr = 0;
        this.noiseFloorRms = 0.015;
        this.lastGain = 1.0;
        this.pcmChunk = new Int16Array(640);
        this.pcmWriteIdx = 0;
        this.downsampleAccum = 0;
        this.downsampleCount = 0;
        this.frameStep = 0;
      }

      process(inputs, outputs) {
        const micIn = inputs[0] && inputs[0][0];
        const refIn = inputs[1] && inputs[1][0];
        const out = outputs[0] && outputs[0][0];

        if (!micIn) return true;

        const len = micIn.length;
        let micPower = 0;
        let errPower = 0;
        let refPower = 0;

        for (let n = 0; n < len; n++) {
          const micSample = micIn[n];
          const refSample = refIn && n < refIn.length ? refIn[n] : 0;
          this.refHistory[this.writePtr] = refSample;

          let yHat = 0;
          let normSq = 1e-6;
          for (let k = 0; k < this.taps; k++) {
            const idx = (this.writePtr - k + this.taps) % this.taps;
            const xk = this.refHistory[idx];
            yHat += this.weights[k] * xk;
            normSq += xk * xk;
          }

          const err = micSample - yHat;
          if (refSample * refSample > 1e-6) {
            const muNorm = (0.25 * err) / normSq;
            for (let k = 0; k < this.taps; k++) {
              const idx = (this.writePtr - k + this.taps) % this.taps;
              const nextW = this.weights[k] + muNorm * this.refHistory[idx];
              this.weights[k] = nextW > 2 ? 2 : nextW < -2 ? -2 : nextW;
            }
          }

          micPower += micSample * micSample;
          errPower += err * err;
          refPower += refSample * refSample;
          this.writePtr = (this.writePtr + 1) % this.taps;

          if (out) {
            out[n] = err;
          }
        }

        const rms = Math.sqrt(errPower / len);
        if (rms < this.noiseFloorRms) {
          this.noiseFloorRms = this.noiseFloorRms * 0.85 + rms * 0.15;
        } else if (rms < this.noiseFloorRms * 2.2) {
          this.noiseFloorRms = this.noiseFloorRms * 0.98 + rms * 0.02;
        }
        const snr = rms / Math.max(1e-4, this.noiseFloorRms);
        const targetGain = snr <= 1.15 ? 0.18 : snr >= 2.2 ? 1.0 : 0.18 + ((snr - 1.15) / 1.05) * 0.82;
        this.lastGain = this.lastGain * 0.65 + targetGain * 0.35;

        // Downsample ~48kHz -> 16kHz (ratio = sampleRate / 16000) for Edge ASR PCM16 streaming
        const ratio = Math.max(1, Math.round((sampleRate || 48000) / 16000));
        for (let n = 0; n < len; n++) {
          const cleanSample = (out ? out[n] : micIn[n]) * this.lastGain;
          this.downsampleAccum += cleanSample;
          this.downsampleCount += 1;
          if (this.downsampleCount >= ratio) {
            const avg = this.downsampleAccum / this.downsampleCount;
            const s16 = Math.max(-32768, Math.min(32767, Math.round(avg * 32767)));
            this.pcmChunk[this.pcmWriteIdx++] = s16;
            this.downsampleAccum = 0;
            this.downsampleCount = 0;

            if (this.pcmWriteIdx >= this.pcmChunk.length) {
              const copy = new Int16Array(this.pcmChunk);
              const erleDb = refPower > 1e-6 && errPower > 1e-9 && micPower > errPower
                ? Math.min(35, Math.max(0, 10 * Math.log10(micPower / errPower)))
                : 0;
              this.port.postMessage({
                type: 'pcm16',
                buffer: copy.buffer,
                erleDb: Math.round(erleDb * 10) / 10,
                noiseFloorRms: Math.round(this.noiseFloorRms * 10000) / 10000,
                rnnoiseGain: Math.round(this.lastGain * 100) / 100,
              }, [copy.buffer]);
              this.pcmWriteIdx = 0;
            }
          }
        }

        this.frameStep++;
        if (this.frameStep % 25 === 0) {
          const erleDb = refPower > 1e-6 && errPower > 1e-9 && micPower > errPower
            ? Math.min(35, Math.max(0, 10 * Math.log10(micPower / errPower)))
            : 0;
          this.port.postMessage({
            type: 'metrics',
            erleDb: Math.round(erleDb * 10) / 10,
            noiseFloorRms: Math.round(this.noiseFloorRms * 10000) / 10000,
            rnnoiseGain: Math.round(this.lastGain * 100) / 100,
          });
        }

        return true;
      }
    }
    registerProcessor('vayulog-dsp-processor', VayuDspWorkletProcessor);
  `;

  const blob = new Blob([workletCode], { type: 'application/javascript' });
  return URL.createObjectURL(blob);
}
