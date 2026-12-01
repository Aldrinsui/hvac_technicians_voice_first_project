import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  NlmsEchoCanceller,
  SiteNoiseFloorCalibrator,
  SpectralNoiseSuppressor,
} from '../src/voice/audioWorkletDsp';
import { EdgeWebSocketAsrAdapter } from '../src/voice/asrAdapter';
import { ContextualBargeInClassifier } from '../src/voice/bargeInClassifier';
import { NeuralRegionalTtsEngine } from '../src/voice/ttsAdapter';

describe('Edge & Offline Speech Stack (AudioWorklet DSP, Edge ASR WS, Neural TTS Cache)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('NLMS Echo Canceller attenuates correlated TTS reference echo and reports positive ERLE dB', () => {
    const aec = new NlmsEchoCanceller(32, 0.35);
    const len = 256;
    const ref = new Float32Array(len);
    const mic = new Float32Array(len);

    for (let i = 0; i < len; i += 1) {
      ref[i] = Math.sin(i * 0.25) * 0.6;
      mic[i] = (i >= 2 ? ref[i - 2] : 0) * 0.75;
    }

    // First block adapts filter weights; second block should achieve strong echo reduction
    aec.processBlock(mic, ref);
    const second = aec.processBlock(mic, ref);
    expect(second.erleDb).toBeGreaterThan(6);
  });

  it('SpectralNoiseSuppressor tracks stationary noise floor and opens gain on vocal bursts', () => {
    const ns = new SpectralNoiseSuppressor();
    const quietHum = new Float32Array(128).fill(0.015);
    let lastQuiet = ns.processFrame(quietHum);
    for (let i = 0; i < 8; i += 1) {
      lastQuiet = ns.processFrame(quietHum);
    }
    expect(lastQuiet.gainApplied).toBeLessThan(0.6);

    const speechBurst = new Float32Array(128);
    for (let i = 0; i < 128; i += 1) {
      speechBurst[i] = Math.sin(i * 0.4) * 0.12;
    }
    let burstRes = ns.processFrame(speechBurst);
    for (let i = 0; i < 6; i += 1) {
      burstRes = ns.processFrame(speechBurst);
    }
    expect(burstRes.gainApplied).toBeGreaterThan(0.75);
  });

  it('SiteNoiseFloorCalibrator adapts ContextualBargeInClassifier threshold to noisy rooftops', () => {
    const calibrator = new SiteNoiseFloorCalibrator();
    calibrator.addSample(0.32, 0.16, 0.25);
    calibrator.addSample(0.30, 0.18, 0.24);
    const profile = calibrator.finalize();
    expect(profile.compressorFloor).toBeCloseTo(0.31, 2);

    const classifier = new ContextualBargeInClassifier();
    classifier.setSiteCalibration(profile);

    const borderline = classifier.scoreFeatures(
      {
        vocalBandEnergy: 0.18, // Would exceed uncalibrated 0.04 gate, but is right on the calibrated 0.17*1.15 floor
        compressorBandEnergy: 0.28,
        vocalToNoiseRatio: 1.3,
        spectralFlux: 0.28,
        rmsEnergy: 0.2,
      },
      {
        phase: 'CONFIRMATION',
        isTtsSpeaking: true,
        hasExpectedKeyword: false,
        keywordMatched: null,
      }
    );
    expect(borderline.isIntentionalBargeIn).toBe(false);
  });

  it('EdgeWebSocketAsrAdapter streams config, PCM16 frames, and parses partial/final hypotheses', async () => {
    const sentPayloads: unknown[] = [];
    let activeSocket: {
      readyState: number;
      binaryType: string;
      onopen: (() => void) | null;
      onmessage: ((e: { data: string }) => void) | null;
      onerror: (() => void) | null;
      onclose: (() => void) | null;
      send: (d: unknown) => void;
      close: () => void;
    } | null = null;

    class MockWebSocket {
      static OPEN = 1;
      readyState = 1;
      binaryType = 'blob';
      onopen: (() => void) | null = null;
      onmessage: ((e: { data: string }) => void) | null = null;
      onerror: (() => void) | null = null;
      onclose: (() => void) | null = null;
      constructor() {
        activeSocket = this;
        setTimeout(() => this.onopen?.(), 0);
      }
      send(data: unknown) {
        sentPayloads.push(data);
      }
      close() {
        this.readyState = 3;
      }
    }

    vi.stubGlobal('WebSocket', MockWebSocket);

    const adapter = new EdgeWebSocketAsrAdapter('wss://edge-asr.local/ws');
    const onFrame = vi.fn();
    const started = await adapter.start('ta-IN', {
      onFrame,
      onNotice: vi.fn(),
      onFatalError: vi.fn(),
    });

    expect(started).toBe(true);
    expect(typeof sentPayloads[0]).toBe('string');
    expect(JSON.parse(sentPayloads[0] as string)).toMatchObject({
      type: 'config',
      language: 'ta-IN',
      sampleRate: 16000,
    });

    const pcm = new Int16Array(640).buffer;
    adapter.pushPcm16Frame(pcm);
    expect(sentPayloads[1]).toBe(pcm);

    activeSocket!.onmessage?.({
      data: JSON.stringify({
        type: 'final',
        transcript: 'LG 1.5 Ton R32 115 PSI',
        confidence: 0.94,
      }),
    });

    expect(onFrame).toHaveBeenCalledWith(
      [{ transcript: 'LG 1.5 Ton R32 115 PSI', confidence: 0.94, rank: 1 }],
      true,
      0
    );
    adapter.stop();
  });

  it('NeuralRegionalTtsEngine caches regional audio clips offline and clears cleanly', async () => {
    const engine = new NeuralRegionalTtsEngine();
    const sampleAudio = new Uint8Array([1, 2, 3, 4]).buffer;

    engine.seedCachedAudio(
      {
        language: 'ta-IN',
        genderMode: 'female',
        rate: 1.0,
        fluentText: 'பதிவு முடிந்தது',
      },
      sampleAudio
    );

    expect(engine.getCacheCount()).toBe(1);
    await engine.clearCache();
    expect(engine.getCacheCount()).toBe(0);
  });
});
