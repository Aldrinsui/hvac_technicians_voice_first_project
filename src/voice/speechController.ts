import type {
  BargeInContext,
  BargeInDecision,
  EndpointingDecision,
  IncrementalBufferSnapshot,
  NBestHypothesis,
} from '../types/dialogue';
import type { IndianLanguageCode } from '../data/indianLanguages';
import { IncrementalStabilityBuffer } from './incrementalBuffer';
import {
  ContextualBargeInClassifier,
  detectExpectedBargeInKeyword,
  REQUIRED_FFT_SIZE,
} from './bargeInClassifier';
import { evaluateSyntacticEndpointing } from './turnTaking';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

export type VoiceGenderMode = 'auto' | 'female' | 'male';

export interface VoiceSettings {
  language: IndianLanguageCode;
  autoDetectLanguage: boolean;
  genderMode: VoiceGenderMode;
  voiceURI: string | null;
  rate: number;
  muted: boolean;
}

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  language: 'en-IN',
  autoDetectLanguage: true,
  genderMode: 'female',
  voiceURI: null,
  rate: 1.0,
  muted: false,
};

const NATURAL_VOICE_HINTS = [
  'natural',
  'neural',
  'online',
  'google',
  'siri',
  'enhanced',
  'premium',
  'wavenet',
];

const FEMALE_VOICE_HINTS = [
  'female',
  'heera',
  'veena',
  'lekha',
  'priya',
  'neerja',
  'swara',
  'aditi',
  'kajal',
  'raveena',
  'samantha',
  'victoria',
  'karen',
  'moira',
  'tessa',
  'fiona',
  'zira',
  'aria',
  'jenny',
  'ava',
  'allison',
  'susan',
  'nicky',
  'kate',
  'serena',
  'google uk english female',
  'google हिन्दी',
];

const MALE_VOICE_HINTS = [
  'male',
  'rishi',
  'prabhat',
  'madhur',
  'arjun',
  'daniel',
  'alex',
  'fred',
  'aaron',
  'david',
  'mark',
  'george',
  'oliver',
  'arthur',
  'google uk english male',
];

const FATAL_ASR_ERRORS = new Set([
  'not-allowed',
  'service-not-allowed',
  'audio-capture',
  'language-not-supported',
]);

const TTS_ECHO_GUARD_MS = 300;
const IDLE_ACOUSTIC_EMIT_INTERVAL_MS = 280;
const ACTIVE_ACOUSTIC_EMIT_INTERVAL_MS = 75;

function scoreVoiceMatch(
  voice: SpeechSynthesisVoice,
  gender: VoiceGenderMode,
  targetLang: IndianLanguageCode
): number {
  const name = voice.name.toLowerCase();
  const lang = voice.lang.toLowerCase();
  const targetLower = targetLang.toLowerCase();
  const targetPrefix = targetLower.split('-')[0];
  let score = 0;

  if (lang === targetLower) score += 100;
  else if (lang.startsWith(`${targetPrefix}-`) || lang === targetPrefix) score += 80;
  else if (lang === 'en-in') score += 35;
  else if (lang.endsWith('-in')) score += 25;
  else if (lang.startsWith('en-')) score += 12;

  // Prefer Neural / Natural / Google / Enhanced voices over robotic compact synthesizers
  if (NATURAL_VOICE_HINTS.some((h) => name.includes(h))) {
    score += 65;
  }
  if (!voice.localService) {
    score += 10;
  }

  if (gender === 'female') {
    if (FEMALE_VOICE_HINTS.some((h) => name.includes(h))) score += 50;
    if (MALE_VOICE_HINTS.some((h) => name.includes(h))) score -= 45;
  } else if (gender === 'male') {
    if (MALE_VOICE_HINTS.some((h) => name.includes(h))) score += 50;
    if (FEMALE_VOICE_HINTS.some((h) => name.includes(h))) score -= 45;
  } else if (voice.default) {
    score += 10;
  }

  return score;
}

export function selectSpeechVoice(
  voices: SpeechSynthesisVoice[],
  settings: VoiceSettings
): { voice: SpeechSynthesisVoice | null; pitch: number; matchedGender: boolean } {
  if (voices.length === 0) {
    return {
      voice: null,
      pitch: settings.genderMode === 'female' ? 1.04 : settings.genderMode === 'male' ? 0.94 : 1.0,
      matchedGender: false,
    };
  }

  if (settings.voiceURI) {
    const exact = voices.find((v) => v.voiceURI === settings.voiceURI);
    if (exact) {
      return { voice: exact, pitch: 1.0, matchedGender: true };
    }
  }

  const ranked = [...voices]
    .map((v) => ({ v, score: scoreVoiceMatch(v, settings.genderMode, settings.language) }))
    .sort((a, b) => b.score - a.score);

  const best = ranked[0]?.v ?? null;
  const bestName = best?.name.toLowerCase() ?? '';
  const hasFemaleMatch = FEMALE_VOICE_HINTS.some((h) => bestName.includes(h));
  const hasMaleMatch = MALE_VOICE_HINTS.some((h) => bestName.includes(h));

  // Keep pitch gentle so neural voices never sound distorted or synthetic
  let pitch = 1.0;
  let matchedGender = true;
  if (settings.genderMode === 'female' && !hasFemaleMatch) {
    pitch = 1.04;
    matchedGender = false;
  } else if (settings.genderMode === 'male' && !hasMaleMatch) {
    pitch = 0.94;
    matchedGender = false;
  }

  return { voice: best, pitch, matchedGender };
}

/**
 * Formats terse UI status/log strings into natural, conversational spoken prosody
 * without altering the canonical FSM responsePlan.text shown on screen.
 */
export function formatTextForFluentSpeech(
  text: string,
  language: IndianLanguageCode = 'en-IN'
): string {
  let spoken = text.trim();
  if (!spoken) return '';

  // Smooth separators into natural breathing pauses
  spoken = spoken
    .replace(/\s*·\s*/g, ', ')
    .replace(/\s*—\s*/g, ', ')
    .replace(/(\d+(?:\.\d+)?)T\b/g, '$1 ton')
    .replace(/\bR32\b/gi, 'R 32')
    .replace(/\bR410A\b/gi, 'R 4 10 A')
    .replace(/\bR22\b/gi, 'R 22')
    .replace(/\bPCB\b/g, 'P C B');

  if (language === 'en-IN') {
    spoken = spoken
      .replace(/₹\s*([\d,]+)/g, (_m, amt: string) => `${amt.replace(/,/g, '')} rupees`)
      .replace(/\bPSI\b/g, 'P S I')
      .replace(/\bAC\b/g, 'A C')
      .replace(/^Logged\s+/i, 'Got it. ')
      .replace(/\.\s*Say Change or Confirm\.?$/i, '. Would you like to change anything, or confirm?')
      .replace(/\.\s*Say Confirm to send\.?$/i, '. Say confirm when you are ready to send.')
      .replace(/^Updated to\s+/i, 'Updated to ');
  } else if (language === 'hi-IN' || language === 'mr-IN') {
    spoken = spoken.replace(/₹\s*([\d,]+)/g, (_m, amt: string) => `${amt.replace(/,/g, '')} रुपये`);
  } else if (language === 'ta-IN') {
    spoken = spoken.replace(/₹\s*([\d,]+)/g, (_m, amt: string) => `${amt.replace(/,/g, '')} ரூபாய்`);
  } else if (language === 'te-IN') {
    spoken = spoken.replace(/₹\s*([\d,]+)/g, (_m, amt: string) => `${amt.replace(/,/g, '')} రూపాయలు`);
  } else if (language === 'kn-IN') {
    spoken = spoken.replace(/₹\s*([\d,]+)/g, (_m, amt: string) => `${amt.replace(/,/g, '')} ರೂಪಾಯಿ`);
  } else if (language === 'ml-IN') {
    spoken = spoken.replace(/₹\s*([\d,]+)/g, (_m, amt: string) => `${amt.replace(/,/g, '')} രൂപ`);
  } else if (language === 'bn-IN' || language === 'as-IN') {
    spoken = spoken.replace(/₹\s*([\d,]+)/g, (_m, amt: string) => `${amt.replace(/,/g, '')} টাকা`);
  } else if (language === 'gu-IN') {
    spoken = spoken.replace(/₹\s*([\d,]+)/g, (_m, amt: string) => `${amt.replace(/,/g, '')} રૂપિયા`);
  } else if (language === 'pa-IN') {
    spoken = spoken.replace(/₹\s*([\d,]+)/g, (_m, amt: string) => `${amt.replace(/,/g, '')} ਰੁਪਏ`);
  } else if (language === 'ur-IN') {
    spoken = spoken.replace(/₹\s*([\d,]+)/g, (_m, amt: string) => `${amt.replace(/,/g, '')} روپے`);
  } else if (language === 'or-IN') {
    spoken = spoken.replace(/₹\s*([\d,]+)/g, (_m, amt: string) => `${amt.replace(/,/g, '')} ଟଙ୍କା`);
  }

  return spoken.replace(/\s+/g, ' ').trim();
}

export interface SpeechControllerCallbacks {
  onBufferUpdate: (snapshot: IncrementalBufferSnapshot, endpointing: EndpointingDecision) => void;
  onUtteranceEndpointed: (hypotheses: NBestHypothesis[]) => void;
  onAcousticDecision: (decision: BargeInDecision) => void;
  onTtsStateChange: (isSpeaking: boolean) => void;
  onMicStateChange: (isListening: boolean, error?: string) => void;
}

/**
 * Web Speech API + Web Audio API + SpeechSynthesis Preemption Controller
 * Bridges Modules 1, 2, 3, and 5 in real-time browser audio sessions.
 */
export class SpeechController {
  private readonly buffer = new IncrementalStabilityBuffer(2);
  private readonly classifier = new ContextualBargeInClassifier();
  private readonly callbacks: SpeechControllerCallbacks;

  private recognition: SpeechRecognitionLike | null = null;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private micStream: MediaStream | null = null;
  private rafId: number | null = null;
  private endpointTimerId: number | null = null;
  private restartTimerId: number | null = null;
  private pendingSpeakTimerId: number | null = null;
  private chromeKeepAliveId: number | null = null;

  private isListening = false;
  private isTtsSpeaking = false;
  private ttsStartedAtMs = 0;
  private activeUtteranceToken = 0;
  private consecutiveVocalWhileSpeaking = 0;
  private lastAcousticEmitAtMs = 0;
  private lastEmittedQuiet = true;

  private latestTranscript = '';
  private latestHypotheses: NBestHypothesis[] = [];
  private latestResultIndex = -1;
  private endpointedResultIndices = new Set<number>();

  private voiceSettings: VoiceSettings = { ...DEFAULT_VOICE_SETTINGS };
  private contextProvider: () => Omit<BargeInContext, 'isTtsSpeaking' | 'hasExpectedKeyword' | 'keywordMatched'>;

  constructor(
    callbacks: SpeechControllerCallbacks,
    contextProvider: () => Omit<BargeInContext, 'isTtsSpeaking' | 'hasExpectedKeyword' | 'keywordMatched'>
  ) {
    this.callbacks = callbacks;
    this.contextProvider = contextProvider;
  }

  public static isSpeechRecognitionSupported(): boolean {
    if (typeof window === 'undefined') return false;
    const w = window as unknown as Record<string, unknown>;
    return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
  }

  public static isAudioContextSupported(): boolean {
    if (typeof window === 'undefined') return false;
    const w = window as unknown as Record<string, unknown>;
    return Boolean(w.AudioContext || w.webkitAudioContext);
  }

  public async startListening(): Promise<void> {
    if (this.isListening) return;

    this.buffer.reset();
    this.classifier.reset();
    this.latestTranscript = '';
    this.latestHypotheses = [];
    this.latestResultIndex = -1;
    this.endpointedResultIndices.clear();
    this.consecutiveVocalWhileSpeaking = 0;

    // 1. Setup Web Audio API AnalyserNode (fftSize = 2048) for Module 2
    try {
      if (navigator.mediaDevices?.getUserMedia && SpeechController.isAudioContextSupported()) {
        this.micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: false, // Keep raw band energy for Bekal et al. classifier visibility
            autoGainControl: false,
          },
        });
        const AudioCtx = (window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext);
        this.audioContext = new AudioCtx();
        if (this.audioContext.state === 'suspended') {
          await this.audioContext.resume();
        }
        const source = this.audioContext.createMediaStreamSource(this.micStream);
        this.analyser = this.audioContext.createAnalyser();
        this.analyser.fftSize = REQUIRED_FFT_SIZE;
        this.analyser.smoothingTimeConstant = 0.25;
        source.connect(this.analyser);
        this.startAcousticMonitorLoop();
      }
    } catch (err) {
      this.cleanupAudioResources();
      const msg = err instanceof Error ? err.message : 'Microphone access denied';
      this.callbacks.onMicStateChange(false, msg);
      return;
    }

    // 2. Setup Web Speech API SpeechRecognition (interimResults=true, maxAlternatives=5)
    const RecognitionCtor =
      ((window as unknown as { SpeechRecognition?: SpeechRecognitionCtor }).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: SpeechRecognitionCtor }).webkitSpeechRecognition);

    if (!RecognitionCtor) {
      this.isListening = true;
      this.callbacks.onMicStateChange(
        true,
        'Audio analyzer active. Browser lacks Web Speech API—use Presets or Chrome/Edge for live ASR.'
      );
      return;
    }

    const rec = new RecognitionCtor();
    rec.lang = this.voiceSettings.language || 'en-IN';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 5;

    rec.onresult = (event: SpeechRecognitionEventLike) => {
      const idx =
        typeof event.resultIndex === 'number'
          ? event.resultIndex
          : event.results.length - 1;
      const result = event.results[idx] ?? event.results[event.results.length - 1];
      if (!result) return;

      // Skip if early TRP endpoint timer already committed this resultIndex
      if (this.endpointedResultIndices.has(idx)) {
        return;
      }

      const hypotheses: NBestHypothesis[] = [];
      for (let i = 0; i < Math.min(5, result.length); i += 1) {
        const alt = result[i];
        const cleanTranscript = alt.transcript.trim();
        if (!cleanTranscript) continue;
        hypotheses.push({
          transcript: cleanTranscript,
          confidence: alt.confidence > 0 ? alt.confidence : Math.max(0.5, 0.9 - i * 0.08),
          rank: i + 1,
        });
      }

      const topTranscript = hypotheses[0]?.transcript ?? '';
      if (!topTranscript) return;

      this.latestTranscript = topTranscript;
      this.latestHypotheses = hypotheses;
      this.latestResultIndex = idx;

      const snapshot = this.buffer.ingestFrame(topTranscript, result.isFinal);
      const endpointing = evaluateSyntacticEndpointing(topTranscript);
      this.callbacks.onBufferUpdate(snapshot, endpointing);

      if (result.isFinal) {
        this.clearEndpointTimer();
        this.endpointedResultIndices.add(idx);
        this.latestTranscript = '';
        this.latestHypotheses = [];
        this.buffer.reset();
        this.callbacks.onUtteranceEndpointed(hypotheses);
      } else {
        // Dynamic Turn-Taking silence timer (Module 3: 750 ms vs 2200 ms)
        this.scheduleEndpointTimer(endpointing.silenceWindowMs);
      }
    };

    rec.onerror = (evt) => {
      if (FATAL_ASR_ERRORS.has(evt.error)) {
        const notice = `Microphone/ASR unavailable (${evt.error}). Check browser permissions.`;
        this.stopListening(notice);
        return;
      }
      if (evt.error !== 'no-speech' && evt.error !== 'aborted') {
        this.callbacks.onMicStateChange(this.isListening, `ASR notice: ${evt.error}`);
      }
    };

    rec.onend = () => {
      if (!this.isListening || !this.recognition) return;
      this.clearRestartTimer();
      // Debounce restart by 150ms to prevent tight error/restart storms
      this.restartTimerId = window.setTimeout(() => {
        if (!this.isListening || !this.recognition) return;
        try {
          this.recognition.lang = this.voiceSettings.language || 'en-IN';
          this.recognition.start();
        } catch {
          // Ignore already-started race
        }
      }, 150);
    };

    this.recognition = rec;
    try {
      rec.start();
      this.isListening = true;
      this.callbacks.onMicStateChange(true);
    } catch (err) {
      this.recognition = null;
      this.cleanupAudioResources();
      const msg = err instanceof Error ? err.message : 'Unable to start SpeechRecognition';
      this.callbacks.onMicStateChange(false, msg);
    }
  }

  public stopListening(errorNotice?: string): void {
    this.isListening = false;
    this.clearEndpointTimer();
    this.clearRestartTimer();

    if (this.recognition) {
      try {
        this.recognition.onend = null;
        this.recognition.onerror = null;
        this.recognition.onresult = null;
        this.recognition.stop();
      } catch {
        // Ignore stop errors
      }
      this.recognition = null;
    }

    this.cleanupAudioResources();
    this.callbacks.onMicStateChange(false, errorNotice);
  }

  private cleanupAudioResources(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    if (this.micStream) {
      for (const track of this.micStream.getTracks()) {
        track.stop();
      }
      this.micStream = null;
    }

    if (this.audioContext) {
      void this.audioContext.close().catch(() => {});
      this.audioContext = null;
      this.analyser = null;
    }
  }

  public setVoiceSettings(next: VoiceSettings): void {
    const prevLang = this.voiceSettings.language;
    this.voiceSettings = { ...next };
    if (next.muted && this.isTtsSpeaking) {
      this.cancelTts();
    }
    if (prevLang !== next.language && this.isListening && this.recognition) {
      this.recognition.lang = next.language;
      this.endpointedResultIndices.clear();
      try {
        this.recognition.abort();
      } catch {
        // Debounced onend restarts with new locale
      }
    }
  }

  public static getAvailableVoices(): SpeechSynthesisVoice[] {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
    return window.speechSynthesis.getVoices();
  }

  public speak(text: string): void {
    this.clearPendingSpeakTimer();
    this.clearChromeKeepAlive();

    if (this.voiceSettings.muted) {
      this.isTtsSpeaking = false;
      this.callbacks.onTtsStateChange(false);
      return;
    }

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.isTtsSpeaking = true;
      this.ttsStartedAtMs = Date.now();
      this.callbacks.onTtsStateChange(true);
      return;
    }

    const fluentText = formatTextForFluentSpeech(text, this.voiceSettings.language);
    if (!fluentText) return;

    const wasSpeaking = this.isTtsSpeaking || window.speechSynthesis.speaking;
    this.activeUtteranceToken += 1;
    const token = this.activeUtteranceToken;

    window.speechSynthesis.cancel();

    const dispatchSpeak = () => {
      if (token !== this.activeUtteranceToken || this.voiceSettings.muted) return;

      const utterance = new SpeechSynthesisUtterance(fluentText);
      const voices = window.speechSynthesis.getVoices();
      const chosen = selectSpeechVoice(voices, this.voiceSettings);

      if (chosen.voice) {
        utterance.voice = chosen.voice;
        utterance.lang = chosen.voice.lang || this.voiceSettings.language;
      } else {
        utterance.lang = this.voiceSettings.language || 'en-IN';
      }
      utterance.rate = this.voiceSettings.rate || 1.0;
      utterance.pitch = chosen.pitch;

      utterance.onstart = () => {
        if (token !== this.activeUtteranceToken) return;
        this.isTtsSpeaking = true;
        this.ttsStartedAtMs = performance.now();
        this.consecutiveVocalWhileSpeaking = 0;
        this.callbacks.onTtsStateChange(true);
      };
      utterance.onend = () => {
        if (token !== this.activeUtteranceToken) return;
        this.clearChromeKeepAlive();
        this.isTtsSpeaking = false;
        this.callbacks.onTtsStateChange(false);
      };
      utterance.onerror = () => {
        if (token !== this.activeUtteranceToken) return;
        this.clearChromeKeepAlive();
        this.isTtsSpeaking = false;
        this.callbacks.onTtsStateChange(false);
      };

      this.isTtsSpeaking = true;
      this.ttsStartedAtMs = performance.now();
      this.consecutiveVocalWhileSpeaking = 0;
      this.callbacks.onTtsStateChange(true);
      window.speechSynthesis.speak(utterance);

      // Chrome pause-bug guard for longer utterances
      this.chromeKeepAliveId = window.setInterval(() => {
        if (
          typeof window !== 'undefined' &&
          'speechSynthesis' in window &&
          window.speechSynthesis.speaking &&
          !window.speechSynthesis.paused
        ) {
          window.speechSynthesis.pause();
          window.speechSynthesis.resume();
        } else {
          this.clearChromeKeepAlive();
        }
      }, 9000);
    };

    // Micro-delay after cancel() avoids Chrome/Safari dropping back-to-back speak() calls
    if (wasSpeaking) {
      this.pendingSpeakTimerId = window.setTimeout(dispatchSpeak, 30);
    } else {
      dispatchSpeak();
    }
  }

  /**
   * Module 5 Speech-Over-Synthesis Priority Preemption:
   * Immediately aborts active SpeechSynthesis output.
   * When `silent = true`, cancels hardware audio without emitting `onTtsStateChange(false)`
   * so the dialogue engine marks the response plan `INTERRUPTED` cleanly.
   */
  public cancelTts(silent = false): void {
    this.activeUtteranceToken += 1;
    this.clearPendingSpeakTimer();
    this.clearChromeKeepAlive();

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.isTtsSpeaking = false;
    this.consecutiveVocalWhileSpeaking = 0;
    if (!silent) {
      this.callbacks.onTtsStateChange(false);
    }
  }

  private startAcousticMonitorLoop(): void {
    let lastSampleTime = 0;

    const tick = (now: number) => {
      if (!this.isListening || !this.analyser) return;

      if (now - lastSampleTime >= ACTIVE_ACOUSTIC_EMIT_INTERVAL_MS) {
        lastSampleTime = now;
        const baseCtx = this.contextProvider();
        const kw = detectExpectedBargeInKeyword(this.latestTranscript);
        const context: BargeInContext = {
          ...baseCtx,
          isTtsSpeaking: this.isTtsSpeaking,
          hasExpectedKeyword: kw.hasExpectedKeyword,
          keywordMatched: kw.keywordMatched,
        };

        let decision = this.classifier.classifyFromAnalyser(this.analyser, context);

        // Acoustic Echo Guard: prevent TTS speaker playback from interrupting itself
        if (this.isTtsSpeaking && decision.isIntentionalBargeIn) {
          const msSinceTtsStart = now - this.ttsStartedAtMs;
          const isEchoWindow = msSinceTtsStart < TTS_ECHO_GUARD_MS;
          this.consecutiveVocalWhileSpeaking += 1;
          const confirmedHumanInterrupt =
            kw.hasExpectedKeyword ||
            (this.consecutiveVocalWhileSpeaking >= 2 && decision.features.vocalBandEnergy >= 0.12);

          if (isEchoWindow || !confirmedHumanInterrupt) {
            decision = {
              ...decision,
              isIntentionalBargeIn: false,
              reason: isEchoWindow
                ? 'TTS onset echo-guard active'
                : 'Awaiting second vocal syllable to confirm barge-in over TTS',
            };
          }
        } else {
          this.consecutiveVocalWhileSpeaking = 0;
        }

        if (decision.isIntentionalBargeIn && this.isTtsSpeaking) {
          // Cancel hardware TTS silently first so App transitions plan to INTERRUPTED cleanly
          this.cancelTts(true);
        }

        const isQuiet =
          !decision.isIntentionalBargeIn && decision.features.rmsEnergy < 0.04;
        const shouldEmitUi =
          !isQuiet ||
          !this.lastEmittedQuiet ||
          now - this.lastAcousticEmitAtMs >= IDLE_ACOUSTIC_EMIT_INTERVAL_MS;

        if (shouldEmitUi) {
          this.lastAcousticEmitAtMs = now;
          this.lastEmittedQuiet = isQuiet;
          this.callbacks.onAcousticDecision(decision);
        }
      }

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private scheduleEndpointTimer(delayMs: number): void {
    this.clearEndpointTimer();
    this.endpointTimerId = window.setTimeout(() => {
      if (this.latestHypotheses.length > 0 && this.latestTranscript.trim().length > 0) {
        if (this.latestResultIndex >= 0) {
          this.endpointedResultIndices.add(this.latestResultIndex);
        }
        const hyps = [...this.latestHypotheses];
        this.latestTranscript = '';
        this.latestHypotheses = [];
        this.buffer.reset();
        this.callbacks.onUtteranceEndpointed(hyps);
      }
    }, delayMs);
  }

  private clearEndpointTimer(): void {
    if (this.endpointTimerId !== null) {
      window.clearTimeout(this.endpointTimerId);
      this.endpointTimerId = null;
    }
  }

  private clearRestartTimer(): void {
    if (this.restartTimerId !== null) {
      window.clearTimeout(this.restartTimerId);
      this.restartTimerId = null;
    }
  }

  private clearPendingSpeakTimer(): void {
    if (this.pendingSpeakTimerId !== null) {
      window.clearTimeout(this.pendingSpeakTimerId);
      this.pendingSpeakTimerId = null;
    }
  }

  private clearChromeKeepAlive(): void {
    if (this.chromeKeepAliveId !== null) {
      window.clearInterval(this.chromeKeepAliveId);
      this.chromeKeepAliveId = null;
    }
  }
}
