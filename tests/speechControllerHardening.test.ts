import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_VOICE_SETTINGS,
  formatTextForFluentSpeech,
  selectSpeechVoice,
  SpeechController,
} from '../src/voice/speechController';
import { extractAcousticFeaturesFromBins } from '../src/voice/bargeInClassifier';

describe('Speech System Hardening & Fluency Audit', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('formats terse UI strings into fluent natural spoken prosody for en-IN and regional languages', () => {
    const enSpoken = formatTextForFluentSpeech(
      'Logged LG 1.5T, R32 115 PSI, Capacitor, ₹1,800 UPI. Say Change or Confirm.',
      'en-IN'
    );
    expect(enSpoken).toBe(
      'Got it. LG 1.5 ton, R 32 115 P S I, Capacitor, 1800 rupees UPI. Would you like to change anything, or confirm?'
    );

    const hiSpoken = formatTextForFluentSpeech(
      'लॉग हुआ: LG 1.5T, R32 115 PSI, ₹1,800 UPI। बदलें या कन्फर्म बोलें।',
      'hi-IN'
    );
    expect(hiSpoken).toContain('1.5 ton');
    expect(hiSpoken).toContain('R 32');
    expect(hiSpoken).toContain('1800 रुपये');

    const taSpoken = formatTextForFluentSpeech('பதிவு: LG 1.5T, ₹1,800', 'ta-IN');
    expect(taSpoken).toContain('1800 ரூபாய்');
  });

  it('prioritizes Natural/Google neural voices and active Indian locale without harsh pitch distortion', () => {
    const mockVoices = [
      { name: 'Compact English', lang: 'en-US', voiceURI: 'compact-en', default: true, localService: true },
      { name: 'Google हिन्दी', lang: 'hi-IN', voiceURI: 'google-hi', default: false, localService: false },
      { name: 'Microsoft Neerja Online (Natural)', lang: 'en-IN', voiceURI: 'neerja', default: false, localService: false },
      { name: 'Microsoft Prabhat Online (Natural)', lang: 'en-IN', voiceURI: 'prabhat', default: false, localService: false },
    ] as SpeechSynthesisVoice[];

    const femaleEn = selectSpeechVoice(mockVoices, {
      ...DEFAULT_VOICE_SETTINGS,
      language: 'en-IN',
      genderMode: 'female',
    });
    expect(femaleEn.voice?.voiceURI).toBe('neerja');
    expect(femaleEn.pitch).toBe(1.0);

    const maleEn = selectSpeechVoice(mockVoices, {
      ...DEFAULT_VOICE_SETTINGS,
      language: 'en-IN',
      genderMode: 'male',
    });
    expect(maleEn.voice?.voiceURI).toBe('prabhat');
    expect(maleEn.pitch).toBe(1.0);

    const hiChoice = selectSpeechVoice(mockVoices, {
      ...DEFAULT_VOICE_SETTINGS,
      language: 'hi-IN',
      genderMode: 'female',
    });
    expect(hiChoice.voice?.voiceURI).toBe('google-hi');
  });

  it('prevents duplicate onUtteranceEndpointed firing when TRP timer fires before browser isFinal', async () => {
    const onUtteranceEndpointed = vi.fn();
    const onBufferUpdate = vi.fn();
    const onMicStateChange = vi.fn();
    let activeRec: {
      onresult: ((evt: unknown) => void) | null;
      onerror: ((evt: { error: string }) => void) | null;
      onend: (() => void) | null;
      start: ReturnType<typeof vi.fn>;
      stop: ReturnType<typeof vi.fn>;
      abort: ReturnType<typeof vi.fn>;
    } | null = null;

    class MockSpeechRecognition {
      lang = 'en-IN';
      continuous = true;
      interimResults = true;
      maxAlternatives = 5;
      onresult = null;
      onerror = null;
      onend = null;
      start = vi.fn();
      stop = vi.fn();
      abort = vi.fn();
      constructor() {
        activeRec = this;
      }
    }

    vi.stubGlobal('SpeechRecognition', MockSpeechRecognition);

    const controller = new SpeechController(
      {
        onBufferUpdate,
        onUtteranceEndpointed,
        onAcousticDecision: vi.fn(),
        onTtsStateChange: vi.fn(),
        onMicStateChange,
      },
      () => ({ phase: 'CAPTURE' })
    );

    await controller.startListening();
    expect(activeRec).not.toBeNull();

    // 1. Interim complete phrase ("Confirm") starts 750ms TRP timer
    activeRec!.onresult?.({
      resultIndex: 0,
      results: {
        length: 1,
        0: {
          isFinal: false,
          length: 1,
          0: { transcript: 'Confirm', confidence: 0.92 },
        },
      },
    });

    vi.advanceTimersByTime(800);
    expect(onUtteranceEndpointed).toHaveBeenCalledTimes(1);

    // 2. Late browser isFinal for the exact same resultIndex=0 must be ignored
    activeRec!.onresult?.({
      resultIndex: 0,
      results: {
        length: 1,
        0: {
          isFinal: true,
          length: 1,
          0: { transcript: 'Confirm', confidence: 0.95 },
        },
      },
    });

    expect(onUtteranceEndpointed).toHaveBeenCalledTimes(1);
    controller.stopListening();
  });

  it('stops cleanly on fatal ASR permission errors instead of looping restarts', async () => {
    const onMicStateChange = vi.fn();
    let activeRec: {
      onerror: ((evt: { error: string }) => void) | null;
      onend: (() => void) | null;
      start: ReturnType<typeof vi.fn>;
      stop: ReturnType<typeof vi.fn>;
      abort: ReturnType<typeof vi.fn>;
    } | null = null;

    class MockSpeechRecognition {
      lang = 'en-IN';
      continuous = true;
      interimResults = true;
      maxAlternatives = 5;
      onresult = null;
      onerror = null;
      onend = null;
      start = vi.fn();
      stop = vi.fn();
      abort = vi.fn();
      constructor() {
        activeRec = this;
      }
    }

    vi.stubGlobal('SpeechRecognition', MockSpeechRecognition);

    const controller = new SpeechController(
      {
        onBufferUpdate: vi.fn(),
        onUtteranceEndpointed: vi.fn(),
        onAcousticDecision: vi.fn(),
        onTtsStateChange: vi.fn(),
        onMicStateChange,
      },
      () => ({ phase: 'CAPTURE' })
    );

    await controller.startListening();
    expect(activeRec!.start).toHaveBeenCalledTimes(1);

    activeRec!.onerror?.({ error: 'not-allowed' });
    activeRec!.onend?.();
    vi.advanceTimersByTime(500);

    expect(activeRec!.start).toHaveBeenCalledTimes(1);
    expect(onMicStateChange).toHaveBeenLastCalledWith(
      false,
      expect.stringContaining('not-allowed')
    );
  });

  it('guards acoustic feature extraction against empty or NaN FFT bins', () => {
    const empty = extractAcousticFeaturesFromBins(new Float32Array(0), 48000, 2048, null);
    expect(empty.features.rmsEnergy).toBe(0);

    const nanBins = new Float32Array(1024);
    nanBins.fill(Number.NaN);
    const safe = extractAcousticFeaturesFromBins(nanBins, 48000, 2048, null);
    expect(Number.isFinite(safe.features.vocalBandEnergy)).toBe(true);
    expect(safe.features.vocalBandEnergy).toBe(0);
  });
});
