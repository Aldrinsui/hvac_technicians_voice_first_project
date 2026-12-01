import type {
  AcousticFeatures,
  BargeInContext,
  BargeInDecision,
} from '../types/dialogue';
import { normalizeIndianRegionalText } from '../data/indianLanguages';
import type { SiteNoiseProfile } from './audioWorkletDsp';

/**
 * Module 2: Contextual Acoustic Barge-In Classifier (Rooftop Noise vs. Intentional Speech)
 *
 * Research Reference:
 * Bekal, Srinivasan, Ronanki, Bodapati, & Kirchhoff (Interspeech 2022),
 * "Contextual Acoustic Barge-In Classification for Spoken Dialog Systems".
 *
 * Mechanism Implemented:
 * - Raw energy / RMS VAD triggers false barge-ins on outdoor AC compressors,
 *   drills, and street horns.
 * - Uses Web Audio API `AnalyserNode` (fftSize = 2048) to extract:
 *   1. Vocal Band Energy Ratio: Energy in speech formants (300 Hz - 3400 Hz)
 *      divided by low-frequency machinery/compressor hum band (50 Hz - 250 Hz).
 *   2. Spectral Flux / Temporal Modulation: Half-wave rectified L1/L2 spectral
 *      flux across the vocal band to separate steady-state mechanical hum
 *      from syllabic human speech modulation.
 * - Fuses acoustic evidence with Dialogue Context (phase, TTS speaking state,
 *   and expected edit/confirm keyword cue) into `bargeInScore` (0.0 to 1.0).
 * - Intentional Barge-In is accepted iff `bargeInScore >= 0.72`.
 */

export const BARGE_IN_THRESHOLD = 0.72;
export const REQUIRED_FFT_SIZE = 2048;

const BARGE_IN_KEYWORDS = [
  'change',
  'edit',
  'update',
  'stop',
  'wait',
  'cancel',
  'confirm',
  'send',
  'ruko',
  'badlo',
  'maathu',
  'aama',
  'haan',
  'no',
  'nahi',
  'illai',
  'psi',
  'amount',
  'rate',
];

export function detectExpectedBargeInKeyword(transcript: string): {
  hasExpectedKeyword: boolean;
  keywordMatched: string | null;
} {
  const lower = normalizeIndianRegionalText(transcript).toLowerCase();
  for (const kw of BARGE_IN_KEYWORDS) {
    const regex = new RegExp(`\\b${kw}\\b`, 'i');
    if (regex.test(lower)) {
      return { hasExpectedKeyword: true, keywordMatched: kw };
    }
  }
  return { hasExpectedKeyword: false, keywordMatched: null };
}

/**
 * Pure acoustic feature extractor operating on FFT magnitude bins (0..255 byte scale
 * from AnalyserNode.getByteFrequencyData or float magnitudes) and optional time-domain PCM.
 */
export function extractAcousticFeaturesFromBins(
  frequencyData: Uint8Array | Float32Array,
  sampleRate: number,
  fftSize: number,
  previousVocalSpectrum: Float32Array | null,
  timeDomainData?: Uint8Array | Float32Array
): { features: AcousticFeatures; currentVocalSpectrum: Float32Array } {
  const numBins = frequencyData.length;
  if (numBins === 0 || sampleRate <= 0 || fftSize <= 0) {
    return {
      features: {
        vocalBandEnergy: 0,
        compressorBandEnergy: 0,
        vocalToNoiseRatio: 0,
        spectralFlux: 0,
        rmsEnergy: 0,
      },
      currentVocalSpectrum: new Float32Array(0),
    };
  }

  const binHz = sampleRate / fftSize;

  const isByte = frequencyData instanceof Uint8Array;
  const norm = (val: number): number => {
    if (!Number.isFinite(val)) return 0;
    return isByte ? val / 255 : Math.max(0, val);
  };

  const compStartBin = Math.max(1, Math.floor(50 / binHz));
  const compEndBin = Math.min(numBins - 1, Math.ceil(250 / binHz));

  const vocalStartBin = Math.max(1, Math.floor(300 / binHz));
  const vocalEndBin = Math.min(numBins - 1, Math.ceil(3400 / binHz));

  let compEnergySum = 0;
  let compCount = 0;
  for (let b = compStartBin; b <= compEndBin; b += 1) {
    const mag = norm(frequencyData[b]);
    compEnergySum += mag * mag;
    compCount += 1;
  }

  const vocalBinsCount = Math.max(1, vocalEndBin - vocalStartBin + 1);
  const currentVocalSpectrum = new Float32Array(vocalBinsCount);

  let vocalEnergySum = 0;
  for (let b = vocalStartBin; b <= vocalEndBin; b += 1) {
    const mag = norm(frequencyData[b]);
    currentVocalSpectrum[b - vocalStartBin] = mag;
    vocalEnergySum += mag * mag;
  }

  const compressorBandEnergy = compCount > 0 ? Math.sqrt(compEnergySum / compCount) : 0;
  const vocalBandEnergy = Math.sqrt(vocalEnergySum / vocalBinsCount);

  // Vocal-to-Compressor Band Energy Ratio
  const vocalToNoiseRatio = vocalBandEnergy / (compressorBandEnergy + 0.015);

  // Spectral Flux (half-wave rectified L1 flux normalized across vocal bins)
  let spectralFlux = 0;
  if (previousVocalSpectrum && previousVocalSpectrum.length === currentVocalSpectrum.length) {
    let fluxSum = 0;
    let energyRef = 0;
    for (let i = 0; i < currentVocalSpectrum.length; i += 1) {
      const diff = currentVocalSpectrum[i] - previousVocalSpectrum[i];
      if (diff > 0) {
        fluxSum += diff;
      }
      energyRef += currentVocalSpectrum[i];
    }
    // Scale relative to active vocal energy, plus raw magnitude sensitivity for bursty syllables
    spectralFlux = energyRef > 0.05 ? Math.min(1, (fluxSum / (energyRef * 0.45 + 0.2))) : 0;
  }

  // Compute RMS energy from timeDomainData if provided, otherwise approximate from spectrum
  let rmsEnergy = 0;
  if (timeDomainData && timeDomainData.length > 0) {
    let sqSum = 0;
    const tdByte = timeDomainData instanceof Uint8Array;
    for (let i = 0; i < timeDomainData.length; i += 1) {
      const sample = tdByte ? (timeDomainData[i] - 128) / 128 : timeDomainData[i];
      sqSum += sample * sample;
    }
    rmsEnergy = Math.min(1, Math.sqrt(sqSum / timeDomainData.length) * 2.2);
  } else {
    rmsEnergy = Math.min(1, Math.max(vocalBandEnergy, compressorBandEnergy));
  }

  return {
    features: {
      vocalBandEnergy: round4(vocalBandEnergy),
      compressorBandEnergy: round4(compressorBandEnergy),
      vocalToNoiseRatio: round4(vocalToNoiseRatio),
      spectralFlux: round4(spectralFlux),
      rmsEnergy: round4(rmsEnergy),
    },
    currentVocalSpectrum,
  };
}

/**
 * Stateful Classifier combining Web Audio AnalyserNode frames with Dialogue Context
 * per Bekal et al. (Interspeech 2022).
 */
export class ContextualBargeInClassifier {
  private previousVocalSpectrum: Float32Array | null = null;
  private fluxHistory: number[] = [];
  private readonly historyWindow = 6;
  private suppressedNoiseCount = 0;
  private validBargeInCount = 0;
  private freqScratch: Uint8Array<ArrayBuffer> | null = null;
  private timeScratch: Uint8Array<ArrayBuffer> | null = null;
  private siteCalibration: SiteNoiseProfile | null = null;

  public setSiteCalibration(profile: SiteNoiseProfile | null): void {
    this.siteCalibration = profile;
  }

  public getSiteCalibration(): SiteNoiseProfile | null {
    return this.siteCalibration;
  }

  /**
   * Evaluate live AnalyserNode frame against Dialogue Context.
   */
  public classifyFromAnalyser(
    analyser: AnalyserNode,
    context: BargeInContext
  ): BargeInDecision {
    if (analyser.fftSize !== REQUIRED_FFT_SIZE) {
      analyser.fftSize = REQUIRED_FFT_SIZE;
    }
    if (!this.freqScratch || this.freqScratch.length !== analyser.frequencyBinCount) {
      this.freqScratch = new Uint8Array(analyser.frequencyBinCount);
    }
    if (!this.timeScratch || this.timeScratch.length !== analyser.fftSize) {
      this.timeScratch = new Uint8Array(analyser.fftSize);
    }
    analyser.getByteFrequencyData(this.freqScratch);
    analyser.getByteTimeDomainData(this.timeScratch);

    const sampleRate = analyser.context?.sampleRate ?? 48000;
    return this.classifyFromBuffers(
      this.freqScratch,
      sampleRate,
      analyser.fftSize,
      context,
      this.timeScratch
    );
  }

  /**
   * Evaluate raw frequency/time-domain buffers (usable both in browser and headless tests).
   */
  public classifyFromBuffers(
    frequencyData: Uint8Array | Float32Array,
    sampleRate: number,
    fftSize: number,
    context: BargeInContext,
    timeDomainData?: Uint8Array | Float32Array
  ): BargeInDecision {
    const { features, currentVocalSpectrum } = extractAcousticFeaturesFromBins(
      frequencyData,
      sampleRate,
      fftSize,
      this.previousVocalSpectrum,
      timeDomainData
    );
    this.previousVocalSpectrum = currentVocalSpectrum;

    // Track rolling peak/mean spectral flux to capture syllabic speech envelope
    this.fluxHistory.push(features.spectralFlux);
    if (this.fluxHistory.length > this.historyWindow) {
      this.fluxHistory.shift();
    }
    const smoothedFlux =
      this.fluxHistory.reduce((acc, v) => acc + v, 0) / this.fluxHistory.length;
    const effectiveFeatures: AcousticFeatures = {
      ...features,
      spectralFlux: round4(Math.max(features.spectralFlux * 0.6 + smoothedFlux * 0.4, smoothedFlux)),
    };

    return this.scoreFeatures(effectiveFeatures, context);
  }

  /**
   * Bekal et al. (2022) Contextual + Acoustic Fusion Scoring
   */
  public scoreFeatures(
    features: AcousticFeatures,
    context: BargeInContext,
    recordTelemetry = true
  ): BargeInDecision {
    const { vocalBandEnergy, vocalToNoiseRatio, spectralFlux, rmsEnergy } = features;

    // 1. Acoustic evidence sub-score (0..1), adapted to per-site calibrated noise floor
    const floorVocal = this.siteCalibration ? Math.max(0.04, this.siteCalibration.vocalNoiseFloor * 1.15) : 0.04;
    const floorRms = this.siteCalibration ? Math.max(0.03, this.siteCalibration.rmsFloor * 0.9) : 0.03;

    // Minimum speech-band energy gate prevents ambient hiss / site baseline from scoring high
    const energyGate = clamp((vocalBandEnergy - floorVocal) / 0.18, 0, 1);

    // Ratio score: ratio <= 1.0 (machinery dominated) -> 0; ratio >= 2.8 (clean vocal) -> 1
    const ratioScore = clamp((vocalToNoiseRatio - 1.0) / 1.8, 0, 1);

    // Modulation / Spectral flux score: steady hum (<= 0.14) -> 0; syllabic speech (>= 0.45) -> 1
    const fluxScore = clamp((spectralFlux - 0.14) / 0.31, 0, 1);

    const acousticScore = round4(
      energyGate * (0.58 * ratioScore + 0.42 * fluxScore)
    );

    // 2. Dialogue Context sub-score (0..1) per Bekal et al. (2022)
    let phasePrior = 0.20;
    if (context.phase === 'CONFIRMATION') phasePrior = 0.35;
    else if (context.phase === 'CONFIGURATION') phasePrior = 0.32;
    else if (context.phase === 'FINAL_COMMIT') phasePrior = 0.12; // Conservative prior during commit

    const ttsWeight = context.isTtsSpeaking ? 0.30 : 0.15;
    const keywordWeight = context.hasExpectedKeyword ? 0.35 : 0.0;
    const contextScore = round4(clamp(phasePrior + ttsWeight + keywordWeight, 0, 1));

    // 3. Fused score with acoustic floor guard so pure compressor noise
    //    cannot cross 0.72 via dialogue context alone
    let rawScore: number;
    if (acousticScore < 0.35 || rmsEnergy < floorRms) {
      rawScore = 0.45 * acousticScore + 0.15 * contextScore;
    } else {
      rawScore = 0.68 * acousticScore + 0.32 * contextScore;
    }

    const bargeInScore = round4(clamp(rawScore, 0, 1));
    const isIntentionalBargeIn = bargeInScore >= BARGE_IN_THRESHOLD;

    let reason = 'Ambient baseline';
    if (isIntentionalBargeIn) {
      reason = context.hasExpectedKeyword
        ? `Intentional speech + keyword "${context.keywordMatched}" (ratio ${vocalToNoiseRatio.toFixed(2)}, flux ${spectralFlux.toFixed(2)})`
        : `Syllabic speech formants confirmed (ratio ${vocalToNoiseRatio.toFixed(2)}, flux ${spectralFlux.toFixed(2)})`;
      if (recordTelemetry && context.isTtsSpeaking) {
        this.validBargeInCount += 1;
      }
    } else if (rmsEnergy >= 0.12 || features.compressorBandEnergy >= 0.12) {
      if (vocalToNoiseRatio < 1.2) {
        reason = `Suppressed low-freq machinery/compressor hum (ratio ${vocalToNoiseRatio.toFixed(2)} < 1.2)`;
      } else if (spectralFlux < 0.2) {
        reason = `Suppressed steady-state mechanical noise (flux ${spectralFlux.toFixed(2)} < 0.20)`;
      } else {
        reason = `Suppressed non-intentional audio spike (score ${bargeInScore.toFixed(2)} < ${BARGE_IN_THRESHOLD})`;
      }
      if (recordTelemetry && context.isTtsSpeaking) {
        this.suppressedNoiseCount += 1;
      }
    }

    return {
      bargeInScore,
      isIntentionalBargeIn,
      threshold: BARGE_IN_THRESHOLD,
      reason,
      acousticScore,
      contextScore,
      features,
      timestamp: Date.now(),
    };
  }

  public getStats(): { suppressedNoiseCount: number; validBargeInCount: number } {
    return {
      suppressedNoiseCount: this.suppressedNoiseCount,
      validBargeInCount: this.validBargeInCount,
    };
  }

  public reset(): void {
    this.previousVocalSpectrum = null;
    this.fluxHistory = [];
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round4(v: number): number {
  return Math.round(v * 10000) / 10000;
}
