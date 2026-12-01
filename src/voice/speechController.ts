import type {
  BargeInContext,
  BargeInDecision,
  EndpointingDecision,
  IncrementalBufferSnapshot,
  NBestHypothesis,
} from '../types/dialogue';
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

  private isListening = false;
  private isTtsSpeaking = false;
  private latestTranscript = '';
  private latestHypotheses: NBestHypothesis[] = [];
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
        const source = this.audioContext.createMediaStreamSource(this.micStream);
        this.analyser = this.audioContext.createAnalyser();
        this.analyser.fftSize = REQUIRED_FFT_SIZE;
        this.analyser.smoothingTimeConstant = 0.25;
        source.connect(this.analyser);
        this.startAcousticMonitorLoop();
      }
    } catch (err) {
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
    rec.lang = 'en-IN';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 5;

    rec.onresult = (event: SpeechRecognitionEventLike) => {
      const result = event.results[event.results.length - 1];
      if (!result) return;

      const hypotheses: NBestHypothesis[] = [];
      for (let i = 0; i < Math.min(5, result.length); i += 1) {
        const alt = result[i];
        hypotheses.push({
          transcript: alt.transcript.trim(),
          confidence: alt.confidence > 0 ? alt.confidence : Math.max(0.5, 0.9 - i * 0.08),
          rank: i + 1,
        });
      }

      const topTranscript = hypotheses[0]?.transcript ?? '';
      this.latestTranscript = topTranscript;
      this.latestHypotheses = hypotheses;

      const snapshot = this.buffer.ingestFrame(topTranscript, result.isFinal);
      const endpointing = evaluateSyntacticEndpointing(topTranscript);
      this.callbacks.onBufferUpdate(snapshot, endpointing);

      if (result.isFinal) {
        this.clearEndpointTimer();
        this.buffer.reset();
        this.callbacks.onUtteranceEndpointed(hypotheses);
      } else {
        // Dynamic Turn-Taking silence timer (Module 3: 750 ms vs 2200 ms)
        this.scheduleEndpointTimer(endpointing.silenceWindowMs);
      }
    };

    rec.onerror = (evt) => {
      if (evt.error !== 'no-speech' && evt.error !== 'aborted') {
        this.callbacks.onMicStateChange(this.isListening, `ASR notice: ${evt.error}`);
      }
    };

    rec.onend = () => {
      if (this.isListening && this.recognition) {
        try {
          this.recognition.start();
        } catch {
          // Ignore already-started race
        }
      }
    };

    this.recognition = rec;
    try {
      rec.start();
      this.isListening = true;
      this.callbacks.onMicStateChange(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start SpeechRecognition';
      this.callbacks.onMicStateChange(false, msg);
    }
  }

  public stopListening(): void {
    this.isListening = false;
    this.clearEndpointTimer();

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    if (this.recognition) {
      try {
        this.recognition.onend = null;
        this.recognition.stop();
      } catch {
        // Ignore stop errors
      }
      this.recognition = null;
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

    this.callbacks.onMicStateChange(false);
  }

  public speak(text: string): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.isTtsSpeaking = true;
      this.callbacks.onTtsStateChange(true);
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-IN';
    utterance.rate = 1.04;
    utterance.pitch = 1.0;

    utterance.onstart = () => {
      this.isTtsSpeaking = true;
      this.callbacks.onTtsStateChange(true);
    };
    utterance.onend = () => {
      this.isTtsSpeaking = false;
      this.callbacks.onTtsStateChange(false);
    };
    utterance.onerror = () => {
      this.isTtsSpeaking = false;
      this.callbacks.onTtsStateChange(false);
    };

    this.isTtsSpeaking = true;
    this.callbacks.onTtsStateChange(true);
    window.speechSynthesis.speak(utterance);
  }

  /**
   * Module 5 Speech-Over-Synthesis Priority Preemption:
   * Immediately aborts active SpeechSynthesis output.
   */
  public cancelTts(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.isTtsSpeaking = false;
    this.callbacks.onTtsStateChange(false);
  }

  private startAcousticMonitorLoop(): void {
    let lastSampleTime = 0;

    const tick = (now: number) => {
      if (!this.isListening || !this.analyser) return;

      if (now - lastSampleTime >= 75) {
        lastSampleTime = now;
        const baseCtx = this.contextProvider();
        const kw = detectExpectedBargeInKeyword(this.latestTranscript);
        const context: BargeInContext = {
          ...baseCtx,
          isTtsSpeaking: this.isTtsSpeaking,
          hasExpectedKeyword: kw.hasExpectedKeyword,
          keywordMatched: kw.keywordMatched,
        };

        const decision = this.classifier.classifyFromAnalyser(this.analyser, context);
        if (decision.isIntentionalBargeIn && this.isTtsSpeaking) {
          this.cancelTts();
        }
        this.callbacks.onAcousticDecision(decision);
      }

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private scheduleEndpointTimer(delayMs: number): void {
    this.clearEndpointTimer();
    this.endpointTimerId = window.setTimeout(() => {
      if (this.latestHypotheses.length > 0 && this.latestTranscript.trim().length > 0) {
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
}
