import type {
  BargeInContext,
  BargeInDecision,
  EndpointingDecision,
  IncrementalBufferSnapshot,
  NBestHypothesis,
} from '../types/dialogue';
import type { IndianLanguageCode } from '../data/indianLanguages';
import {
  BrowserWebSpeechAsrAdapter,
  EdgeWebSocketAsrAdapter,
  OfflineLocalAsrAdapter,
  type AsrAdapterCallbacks,
  type AsrProviderAdapter,
  type AsrProviderMode,
} from './asrAdapter';
import {
  createVayuDspWorkletModuleUrl,
  SiteNoiseFloorCalibrator,
  type DspTelemetrySnapshot,
  type SiteNoiseProfile,
} from './audioWorkletDsp';
import {
  ContextualBargeInClassifier,
  detectExpectedBargeInKeyword,
  REQUIRED_FFT_SIZE,
} from './bargeInClassifier';
import { IncrementalStabilityBuffer } from './incrementalBuffer';
import {
  NeuralRegionalTtsEngine,
  selectSpeechVoice,
  type TtsEngineMode,
  type VoiceGenderMode,
} from './ttsAdapter';
import { evaluateSyntacticEndpointing } from './turnTaking';

export { selectSpeechVoice };
export type { AsrProviderMode, DspTelemetrySnapshot, SiteNoiseProfile, TtsEngineMode, VoiceGenderMode };

export interface VoiceSettings {
  language: IndianLanguageCode;
  autoDetectLanguage: boolean;
  genderMode: VoiceGenderMode;
  voiceURI: string | null;
  rate: number;
  muted: boolean;
  asrMode: AsrProviderMode;
  edgeAsrWsUrl: string;
  ttsMode: TtsEngineMode;
  neuralTtsUrl: string;
}

const ENV_EDGE_ASR_URL =
  typeof import.meta !== 'undefined' && import.meta.env
    ? ((import.meta.env.VITE_EDGE_ASR_WS_URL as string | undefined) ?? '')
    : '';

const ENV_NEURAL_TTS_URL =
  typeof import.meta !== 'undefined' && import.meta.env
    ? ((import.meta.env.VITE_NEURAL_TTS_URL as string | undefined) ?? '')
    : '';

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  language: 'en-IN',
  autoDetectLanguage: true,
  genderMode: 'female',
  voiceURI: null,
  rate: 1.0,
  muted: false,
  asrMode: 'auto',
  edgeAsrWsUrl: ENV_EDGE_ASR_URL,
  ttsMode: 'auto',
  neuralTtsUrl: ENV_NEURAL_TTS_URL,
};

const TTS_ECHO_GUARD_MS = 300;
const IDLE_ACOUSTIC_EMIT_INTERVAL_MS = 280;
const ACTIVE_ACOUSTIC_EMIT_INTERVAL_MS = 75;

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
  onTtsStateChange: (isSpeaking: boolean, source?: 'CACHE' | 'NEURAL_EDGE' | 'OS_NATURAL') => void;
  onMicStateChange: (isListening: boolean, error?: string) => void;
  onDspTelemetry?: (snapshot: DspTelemetrySnapshot) => void;
  onAsrAdapterChange?: (adapterLabel: string) => void;
}

/**
 * Edge & Offline Speech Controller:
 * - Interchangeable ASR Adapter (Edge WebSocket IndicConformer/Whisper <-> Browser Web Speech <-> Offline DSP VAD)
 * - Dual-Tier Neural Regional TTS + Offline Cache + Reference Bus
 * - AudioWorklet DSP Pipeline (NLMS Echo Subtraction + RNNoise-style Noise Floor + Site Calibration)
 */
export class SpeechController {
  private readonly buffer = new IncrementalStabilityBuffer(2);
  private readonly classifier = new ContextualBargeInClassifier();
  private readonly ttsEngine = new NeuralRegionalTtsEngine();
  private readonly siteCalibrator = new SiteNoiseFloorCalibrator();
  private readonly callbacks: SpeechControllerCallbacks;

  private activeAsrAdapter: AsrProviderAdapter | null = null;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private workletBlobUrl: string | null = null;
  private ttsRefBusNode: GainNode | null = null;
  private micStream: MediaStream | null = null;
  private rafId: number | null = null;
  private endpointTimerId: number | null = null;
  private calibrationTimerId: number | null = null;

  private isListening = false;
  private isTtsSpeaking = false;
  private isCalibratingSite = false;
  private ttsStartedAtMs = 0;
  private consecutiveVocalWhileSpeaking = 0;
  private lastAcousticEmitAtMs = 0;
  private lastEmittedQuiet = true;
  private lastDecision: BargeInDecision | null = null;

  private dspSnapshot: DspTelemetrySnapshot = {
    workletActive: false,
    echoCancellationErleDb: 0,
    noiseFloorRms: 0.015,
    rnnoiseGain: 1.0,
    siteCalibration: null,
  };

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
    this.ttsEngine.attachAudioReferenceSink(
      () => this.audioContext,
      () => this.ttsRefBusNode
    );
  }

  public static isSpeechRecognitionSupported(): boolean {
    return BrowserWebSpeechAsrAdapter.isSupported();
  }

  public static isAudioContextSupported(): boolean {
    if (typeof window === 'undefined') return false;
    const w = window as unknown as Record<string, unknown>;
    return Boolean(w.AudioContext || w.webkitAudioContext);
  }

  public static getAvailableVoices(): SpeechSynthesisVoice[] {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
    return window.speechSynthesis.getVoices();
  }

  public getTtsCacheCount(): number {
    return this.ttsEngine.getCacheCount();
  }

  public async clearTtsCache(): Promise<void> {
    await this.ttsEngine.clearCache();
  }

  public getDspTelemetry(): DspTelemetrySnapshot {
    return { ...this.dspSnapshot };
  }

  /**
   * Calibrates per-site noise floor (compressor 50–250 Hz & broadband RMS)
   * from current/incoming acoustic frames and adapts ContextualBargeInClassifier.
   */
  public calibrateSiteNoise(durationMs = 900, onComplete?: (profile: SiteNoiseProfile) => void): void {
    this.siteCalibrator.reset();
    this.isCalibratingSite = true;

    if (this.lastDecision) {
      this.siteCalibrator.addSample(
        this.lastDecision.features.compressorBandEnergy,
        this.lastDecision.features.vocalBandEnergy,
        this.lastDecision.features.rmsEnergy
      );
    }

    if (this.calibrationTimerId !== null) {
      window.clearTimeout(this.calibrationTimerId);
    }

    this.calibrationTimerId = window.setTimeout(() => {
      this.isCalibratingSite = false;
      this.calibrationTimerId = null;
      const profile = this.siteCalibrator.finalize();
      this.classifier.setSiteCalibration(profile);
      this.dspSnapshot = {
        ...this.dspSnapshot,
        siteCalibration: profile,
      };
      this.callbacks.onDspTelemetry?.(this.getDspTelemetry());
      onComplete?.(profile);
    }, durationMs);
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

    // 1. Setup Web Audio API + AudioWorklet DSP Pipeline (NLMS Echo Subtraction + RNNoise)
    try {
      if (navigator.mediaDevices?.getUserMedia && SpeechController.isAudioContextSupported()) {
        this.micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: false, // Preserve raw spectral features for custom DSP + Bekal classifier
            autoGainControl: false,
          },
        });
        const AudioCtx = (window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext);
        this.audioContext = new AudioCtx();
        if (this.audioContext.state === 'suspended') {
          await this.audioContext.resume();
        }
        const micSource = this.audioContext.createMediaStreamSource(this.micStream);
        this.analyser = this.audioContext.createAnalyser();
        this.analyser.fftSize = REQUIRED_FFT_SIZE;
        this.analyser.smoothingTimeConstant = 0.25;

        await this.setupDspGraph(micSource);
        this.startAcousticMonitorLoop();
      }
    } catch (err) {
      this.cleanupAudioResources();
      const msg = err instanceof Error ? err.message : 'Microphone access denied';
      this.callbacks.onMicStateChange(false, msg);
      return;
    }

    // 2. Start Interchangeable ASR Provider Adapter
    await this.startAsrAdapterChain();
  }

  private async setupDspGraph(micSource: MediaStreamAudioSourceNode): Promise<void> {
    if (!this.audioContext || !this.analyser) return;

    const supportsWorklet =
      typeof AudioWorkletNode !== 'undefined' && Boolean(this.audioContext.audioWorklet);

    if (supportsWorklet) {
      const moduleUrl = createVayuDspWorkletModuleUrl();
      if (moduleUrl) {
        try {
          this.workletBlobUrl = moduleUrl;
          await this.audioContext.audioWorklet.addModule(moduleUrl);

          const worklet = new AudioWorkletNode(this.audioContext, 'vayulog-dsp-processor', {
            numberOfInputs: 2,
            numberOfOutputs: 1,
            outputChannelCount: [1],
          });

          this.ttsRefBusNode = this.audioContext.createGain();
          this.ttsRefBusNode.gain.value = 1.0;

          micSource.connect(worklet, 0, 0);
          this.ttsRefBusNode.connect(worklet, 0, 1);
          worklet.connect(this.analyser);

          worklet.port.onmessage = (evt: MessageEvent) => {
            const data = evt.data as {
              type?: 'pcm16' | 'metrics';
              buffer?: ArrayBuffer;
              erleDb?: number;
              noiseFloorRms?: number;
              rnnoiseGain?: number;
            };
            if (data.type === 'pcm16' && data.buffer) {
              this.activeAsrAdapter?.pushPcm16Frame?.(data.buffer);
            }
            if (typeof data.erleDb === 'number' || typeof data.noiseFloorRms === 'number') {
              this.dspSnapshot = {
                ...this.dspSnapshot,
                workletActive: true,
                echoCancellationErleDb: data.erleDb ?? this.dspSnapshot.echoCancellationErleDb,
                noiseFloorRms: data.noiseFloorRms ?? this.dspSnapshot.noiseFloorRms,
                rnnoiseGain: data.rnnoiseGain ?? this.dspSnapshot.rnnoiseGain,
              };
              this.callbacks.onDspTelemetry?.(this.getDspTelemetry());
            }
          };

          this.workletNode = worklet;
          this.dspSnapshot = { ...this.dspSnapshot, workletActive: true };
          this.callbacks.onDspTelemetry?.(this.getDspTelemetry());
          return;
        } catch {
          // Fall back gracefully to direct AnalyserNode connection if Blob AudioWorklet is blocked by CSP
        }
      }
    }

    micSource.connect(this.analyser);
    this.dspSnapshot = { ...this.dspSnapshot, workletActive: false };
    this.callbacks.onDspTelemetry?.(this.getDspTelemetry());
  }

  private async startAsrAdapterChain(): Promise<void> {
    const mode = this.voiceSettings.asrMode;
    const candidates: AsrProviderAdapter[] = [];

    if (mode === 'edge_ws' || (mode === 'auto' && this.voiceSettings.edgeAsrWsUrl.trim().length > 0)) {
      candidates.push(new EdgeWebSocketAsrAdapter(this.voiceSettings.edgeAsrWsUrl));
    }
    if (mode === 'web_speech' || mode === 'auto') {
      candidates.push(new BrowserWebSpeechAsrAdapter());
    }
    candidates.push(new OfflineLocalAsrAdapter());

    const makeCallbacks = (
      _adapter: AsrProviderAdapter,
      nextFallbackIndex: number
    ): AsrAdapterCallbacks => ({
      onFrame: (hyps, isFinal, idx) => this.handleAsrFrame(hyps, isFinal, idx),
      onNotice: (msg) => {
        this.callbacks.onMicStateChange(this.isListening, msg ?? undefined);
      },
      onFatalError: (errMsg) => {
        this.stopListening(errMsg);
      },
      onFallbackRequested: (reason) => {
        if (nextFallbackIndex < candidates.length) {
          void activateCandidate(nextFallbackIndex, reason);
        }
      },
    });

    const activateCandidate = async (index: number, fallbackReason?: string): Promise<void> => {
      if (index >= candidates.length) return;
      const adapter = candidates[index];
      this.activeAsrAdapter?.stop();
      this.activeAsrAdapter = adapter;

      const ok = await adapter.start(
        this.voiceSettings.language,
        makeCallbacks(adapter, index + 1)
      );

      if (ok) {
        this.isListening = true;
        this.callbacks.onAsrAdapterChange?.(adapter.label);
        const notice =
          adapter.id === 'offline_vad'
            ? fallbackReason
              ? `${fallbackReason} Offline AudioWorklet DSP active—use Quick Say or Tap-to-Patch.`
              : 'Offline AudioWorklet DSP active—use Quick Say or Tap-to-Patch.'
            : undefined;
        this.callbacks.onMicStateChange(true, notice);
      } else if (index + 1 < candidates.length) {
        await activateCandidate(index + 1, fallbackReason);
      } else {
        this.cleanupAudioResources();
        this.isListening = false;
        this.callbacks.onMicStateChange(false, fallbackReason ?? 'Unable to start ASR adapter');
      }
    };

    await activateCandidate(0);
  }

  private handleAsrFrame(
    hypotheses: NBestHypothesis[],
    isFinal: boolean,
    resultIndex: number
  ): void {
    if (this.endpointedResultIndices.has(resultIndex)) {
      return;
    }
    const topTranscript = hypotheses[0]?.transcript ?? '';
    if (!topTranscript) return;

    this.latestTranscript = topTranscript;
    this.latestHypotheses = hypotheses;
    this.latestResultIndex = resultIndex;

    const snapshot = this.buffer.ingestFrame(topTranscript, isFinal);
    const endpointing = evaluateSyntacticEndpointing(topTranscript);
    this.callbacks.onBufferUpdate(snapshot, endpointing);

    if (isFinal) {
      this.clearEndpointTimer();
      this.endpointedResultIndices.add(resultIndex);
      this.latestTranscript = '';
      this.latestHypotheses = [];
      this.buffer.reset();
      this.callbacks.onUtteranceEndpointed(hypotheses);
    } else {
      this.scheduleEndpointTimer(endpointing.silenceWindowMs);
    }
  }

  public stopListening(errorNotice?: string): void {
    this.isListening = false;
    this.clearEndpointTimer();

    if (this.activeAsrAdapter) {
      this.activeAsrAdapter.stop();
      this.activeAsrAdapter = null;
    }

    this.cleanupAudioResources();
    this.callbacks.onMicStateChange(false, errorNotice);
  }

  private cleanupAudioResources(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    if (this.workletNode) {
      try {
        this.workletNode.port.onmessage = null;
        this.workletNode.disconnect();
      } catch {
        // Ignore
      }
      this.workletNode = null;
    }

    if (this.ttsRefBusNode) {
      try {
        this.ttsRefBusNode.disconnect();
      } catch {
        // Ignore
      }
      this.ttsRefBusNode = null;
    }

    if (this.workletBlobUrl) {
      try {
        URL.revokeObjectURL(this.workletBlobUrl);
      } catch {
        // Ignore
      }
      this.workletBlobUrl = null;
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

    this.dspSnapshot = { ...this.dspSnapshot, workletActive: false };
    this.callbacks.onDspTelemetry?.(this.getDspTelemetry());
  }

  public setVoiceSettings(next: VoiceSettings): void {
    const prevLang = this.voiceSettings.language;
    const prevAsrMode = this.voiceSettings.asrMode;
    const prevAsrUrl = this.voiceSettings.edgeAsrWsUrl;

    this.voiceSettings = { ...next };

    if (next.muted && this.isTtsSpeaking) {
      this.cancelTts();
    }

    if (this.isListening) {
      if (prevAsrMode !== next.asrMode || prevAsrUrl !== next.edgeAsrWsUrl) {
        this.endpointedResultIndices.clear();
        void this.startAsrAdapterChain();
        return;
      }
      if (prevLang !== next.language) {
        this.endpointedResultIndices.clear();
        this.activeAsrAdapter?.setLanguage(next.language);
      }
    }
  }

  public speak(text: string): void {
    if (this.voiceSettings.muted) {
      this.isTtsSpeaking = false;
      this.callbacks.onTtsStateChange(false);
      return;
    }

    const fluentText = formatTextForFluentSpeech(text, this.voiceSettings.language);
    if (!fluentText) return;

    void this.ttsEngine.speak(
      {
        text,
        fluentText,
        language: this.voiceSettings.language,
        genderMode: this.voiceSettings.genderMode,
        voiceURI: this.voiceSettings.voiceURI,
        rate: this.voiceSettings.rate,
        ttsMode: this.voiceSettings.ttsMode,
        neuralTtsUrl: this.voiceSettings.neuralTtsUrl,
      },
      {
        onStart: (source) => {
          this.isTtsSpeaking = true;
          this.ttsStartedAtMs = performance.now();
          this.consecutiveVocalWhileSpeaking = 0;
          this.callbacks.onTtsStateChange(true, source);
        },
        onEnd: () => {
          this.isTtsSpeaking = false;
          this.callbacks.onTtsStateChange(false);
        },
        onError: () => {
          this.isTtsSpeaking = false;
          this.callbacks.onTtsStateChange(false);
        },
      }
    );
  }

  /**
   * Module 5 Speech-Over-Synthesis Priority Preemption:
   * Immediately aborts active SpeechSynthesis or Neural AudioBuffer playback.
   */
  public cancelTts(silent = false): void {
    this.ttsEngine.cancel(silent);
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
        this.lastDecision = decision;

        if (this.isCalibratingSite) {
          this.siteCalibrator.addSample(
            decision.features.compressorBandEnergy,
            decision.features.vocalBandEnergy,
            decision.features.rmsEnergy
          );
        }

        // Echo Guard: stronger when AudioWorklet NLMS is inactive, lighter when NLMS ERLE >= 6 dB
        if (this.isTtsSpeaking && decision.isIntentionalBargeIn) {
          const msSinceTtsStart = now - this.ttsStartedAtMs;
          const workletSubtractedEcho =
            this.dspSnapshot.workletActive && this.dspSnapshot.echoCancellationErleDb >= 6;
          const isEchoWindow = !workletSubtractedEcho && msSinceTtsStart < TTS_ECHO_GUARD_MS;

          this.consecutiveVocalWhileSpeaking += 1;
          const confirmedHumanInterrupt =
            kw.hasExpectedKeyword ||
            workletSubtractedEcho ||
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
}
