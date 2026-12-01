import type { IndianLanguageCode } from '../data/indianLanguages';
import type { NBestHypothesis } from '../types/dialogue';

export type AsrProviderMode = 'auto' | 'edge_ws' | 'web_speech' | 'offline_vad';

export interface AsrAdapterCallbacks {
  onFrame: (hypotheses: NBestHypothesis[], isFinal: boolean, resultIndex: number) => void;
  onNotice: (message: string | null) => void;
  onFatalError: (errorMessage: string) => void;
  onFallbackRequested?: (reason: string) => void;
}

export interface AsrProviderAdapter {
  readonly id: Exclude<AsrProviderMode, 'auto'>;
  readonly label: string;
  start: (language: IndianLanguageCode, callbacks: AsrAdapterCallbacks) => Promise<boolean>;
  stop: () => void;
  setLanguage: (language: IndianLanguageCode) => void;
  pushPcm16Frame?: (pcmBuffer: ArrayBuffer) => void;
}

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

const FATAL_ASR_ERRORS = new Set([
  'not-allowed',
  'service-not-allowed',
  'audio-capture',
  'language-not-supported',
]);

/**
 * Adapter 1: Edge Streaming WebSocket ASR (IndicConformer / Whisper / Sarvam Gateway).
 * Streams 16 kHz PCM16 frames from the AudioWorklet DSP pipeline and receives N-best JSON frames.
 */
export class EdgeWebSocketAsrAdapter implements AsrProviderAdapter {
  public readonly id = 'edge_ws' as const;
  public readonly label = 'Edge WebSocket ASR (IndicConformer / Whisper)';

  private wsUrl: string;
  private socket: WebSocket | null = null;
  private active = false;
  private currentLang: IndianLanguageCode = 'en-IN';
  private callbacks: AsrAdapterCallbacks | null = null;
  private resultSeq = 0;

  constructor(wsUrl: string) {
    this.wsUrl = wsUrl.trim();
  }

  public setUrl(wsUrl: string): void {
    this.wsUrl = wsUrl.trim();
  }

  public async start(
    language: IndianLanguageCode,
    callbacks: AsrAdapterCallbacks
  ): Promise<boolean> {
    this.currentLang = language;
    this.callbacks = callbacks;
    this.resultSeq = 0;

    if (!this.wsUrl || typeof WebSocket === 'undefined') {
      callbacks.onFallbackRequested?.('No Edge ASR WebSocket URL configured.');
      return false;
    }

    return new Promise<boolean>((resolve) => {
      let settled = false;
      try {
        const ws = new WebSocket(this.wsUrl);
        ws.binaryType = 'arraybuffer';
        this.socket = ws;

        const connectTimer = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            try {
              ws.close();
            } catch {
              // Ignore
            }
            callbacks.onFallbackRequested?.('Edge ASR connection timed out.');
            resolve(false);
          }
        }, 2500);

        ws.onopen = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(connectTimer);
          this.active = true;
          ws.send(
            JSON.stringify({
              type: 'config',
              language: this.currentLang,
              sampleRate: 16000,
              encoding: 'pcm_s16le',
              maxAlternatives: 5,
            })
          );
          callbacks.onNotice(`Connected to Edge Streaming ASR (${this.currentLang})`);
          resolve(true);
        };

        ws.onmessage = (evt) => {
          if (typeof evt.data !== 'string' || !this.callbacks) return;
          try {
            const payload = JSON.parse(evt.data) as {
              type?: 'partial' | 'final';
              isFinal?: boolean;
              transcript?: string;
              confidence?: number;
              hypotheses?: NBestHypothesis[];
              resultIndex?: number;
            };
            const isFinal = Boolean(payload.isFinal || payload.type === 'final');
            const hyps: NBestHypothesis[] =
              Array.isArray(payload.hypotheses) && payload.hypotheses.length > 0
                ? payload.hypotheses
                : payload.transcript
                  ? [
                      {
                        transcript: payload.transcript.trim(),
                        confidence: payload.confidence ?? 0.9,
                        rank: 1,
                      },
                    ]
                  : [];

            if (hyps.length === 0 || !hyps[0].transcript) return;
            const idx = typeof payload.resultIndex === 'number' ? payload.resultIndex : this.resultSeq;
            this.callbacks.onFrame(hyps, isFinal, idx);
            if (isFinal) {
              this.resultSeq += 1;
            }
          } catch {
            // Ignore malformed gateway frames
          }
        };

        ws.onerror = () => {
          if (!settled) {
            settled = true;
            window.clearTimeout(connectTimer);
            callbacks.onFallbackRequested?.('Edge ASR WebSocket unreachable.');
            resolve(false);
          }
        };

        ws.onclose = () => {
          if (this.active) {
            this.active = false;
            this.callbacks?.onNotice('Edge ASR WebSocket disconnected.');
          }
        };
      } catch {
        callbacks.onFallbackRequested?.('Invalid Edge ASR WebSocket URL.');
        resolve(false);
      }
    });
  }

  public pushPcm16Frame(pcmBuffer: ArrayBuffer): void {
    if (!this.active || !this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    this.socket.send(pcmBuffer);
  }

  public setLanguage(language: IndianLanguageCode): void {
    this.currentLang = language;
    if (this.active && this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ type: 'set_language', language }));
    }
  }

  public stop(): void {
    this.active = false;
    if (this.socket) {
      try {
        if (this.socket.readyState === WebSocket.OPEN) {
          this.socket.send(JSON.stringify({ type: 'stop' }));
        }
        this.socket.close();
      } catch {
        // Ignore close errors
      }
      this.socket = null;
    }
    this.callbacks = null;
  }
}

/**
 * Adapter 2: Browser Web Speech API (Chrome / Edge SpeechRecognition).
 */
export class BrowserWebSpeechAsrAdapter implements AsrProviderAdapter {
  public readonly id = 'web_speech' as const;
  public readonly label = 'Browser Web Speech API';

  private recognition: SpeechRecognitionLike | null = null;
  private active = false;
  private currentLang: IndianLanguageCode = 'en-IN';
  private restartTimerId: number | null = null;
  private callbacks: AsrAdapterCallbacks | null = null;

  public static isSupported(): boolean {
    if (typeof window === 'undefined') return false;
    const w = window as unknown as Record<string, unknown>;
    return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
  }

  public async start(
    language: IndianLanguageCode,
    callbacks: AsrAdapterCallbacks
  ): Promise<boolean> {
    this.currentLang = language;
    this.callbacks = callbacks;

    if (typeof window === 'undefined') return false;
    const RecognitionCtor =
      ((window as unknown as { SpeechRecognition?: SpeechRecognitionCtor }).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: SpeechRecognitionCtor })
          .webkitSpeechRecognition);

    if (!RecognitionCtor) {
      callbacks.onFallbackRequested?.('Browser lacks Web Speech API.');
      return false;
    }

    const rec = new RecognitionCtor();
    rec.lang = language || 'en-IN';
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

      const hypotheses: NBestHypothesis[] = [];
      for (let i = 0; i < Math.min(5, result.length); i += 1) {
        const alt = result[i];
        const clean = alt.transcript.trim();
        if (!clean) continue;
        hypotheses.push({
          transcript: clean,
          confidence: alt.confidence > 0 ? alt.confidence : Math.max(0.5, 0.9 - i * 0.08),
          rank: i + 1,
        });
      }

      if (hypotheses.length === 0) return;
      this.callbacks?.onFrame(hypotheses, result.isFinal, idx);
    };

    rec.onerror = (evt) => {
      if (FATAL_ASR_ERRORS.has(evt.error)) {
        this.active = false;
        this.callbacks?.onFatalError(
          `Microphone/ASR unavailable (${evt.error}). Check browser permissions.`
        );
        return;
      }
      if (evt.error !== 'no-speech' && evt.error !== 'aborted') {
        this.callbacks?.onNotice(`ASR notice: ${evt.error}`);
      }
    };

    rec.onend = () => {
      if (!this.active || !this.recognition) return;
      this.clearRestartTimer();
      this.restartTimerId = window.setTimeout(() => {
        if (!this.active || !this.recognition) return;
        try {
          this.recognition.lang = this.currentLang || 'en-IN';
          this.recognition.start();
        } catch {
          // Ignore already-started race
        }
      }, 150);
    };

    this.recognition = rec;
    try {
      rec.start();
      this.active = true;
      return true;
    } catch (err) {
      this.recognition = null;
      const msg = err instanceof Error ? err.message : 'Unable to start SpeechRecognition';
      callbacks.onFallbackRequested?.(msg);
      return false;
    }
  }

  public setLanguage(language: IndianLanguageCode): void {
    this.currentLang = language;
    if (this.active && this.recognition) {
      this.recognition.lang = language;
      try {
        this.recognition.abort();
      } catch {
        // Debounced onend restarts with new locale
      }
    }
  }

  public stop(): void {
    this.active = false;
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
    this.callbacks = null;
  }

  private clearRestartTimer(): void {
    if (this.restartTimerId !== null) {
      window.clearTimeout(this.restartTimerId);
      this.restartTimerId = null;
    }
  }
}

/**
 * Adapter 3: Offline Edge Acoustic VAD Fallback (iOS Safari / Offline Basements).
 * Keeps the AudioWorklet DSP + Barge-In classifier live even without cloud ASR.
 */
export class OfflineLocalAsrAdapter implements AsrProviderAdapter {
  public readonly id = 'offline_vad' as const;
  public readonly label = 'Offline AudioWorklet VAD Mode';

  public async start(
    language: IndianLanguageCode,
    callbacks: AsrAdapterCallbacks
  ): Promise<boolean> {
    callbacks.onNotice(
      `Offline DSP active (${language}). Configure an Edge ASR WebSocket URL or use Quick Say / Tap-to-Patch offline.`
    );
    return true;
  }

  public setLanguage(_language: IndianLanguageCode): void {}
  public stop(): void {}
}
