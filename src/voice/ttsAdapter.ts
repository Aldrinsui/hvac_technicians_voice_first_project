import type { IndianLanguageCode } from '../data/indianLanguages';

export type TtsEngineMode = 'auto' | 'neural_edge' | 'os_natural';
export type VoiceGenderMode = 'auto' | 'female' | 'male';

export interface TtsSpeakConfig {
  text: string;
  fluentText: string;
  language: IndianLanguageCode;
  genderMode: VoiceGenderMode;
  voiceURI: string | null;
  rate: number;
  ttsMode: TtsEngineMode;
  neuralTtsUrl: string;
}

export interface TtsPlaybackCallbacks {
  onStart: (source: 'CACHE' | 'NEURAL_EDGE' | 'OS_NATURAL') => void;
  onEnd: () => void;
  onError: () => void;
}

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
  settings: { language: IndianLanguageCode; genderMode: VoiceGenderMode; voiceURI: string | null }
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

const CACHE_NAME = 'vayulog-neural-tts-v1';

/**
 * Dual-tier Neural Regional TTS Engine:
 * 1. Memory + Cache API store for instant offline playback across all 13 Indian locales.
 * 2. Neural Edge HTTP endpoint (Sarvam / Azure / Indic-TTS) routed through Web Audio API
 *    to both speaker output AND the AudioWorklet NLMS echo reference bus.
 * 3. OS Natural SpeechSynthesis fallback when offline without a cached buffer.
 */
export class NeuralRegionalTtsEngine {
  private readonly memoryCache = new Map<string, ArrayBuffer>();
  private activeSourceNode: AudioBufferSourceNode | null = null;
  private activeToken = 0;
  private pendingSpeakTimerId: number | null = null;
  private chromeKeepAliveId: number | null = null;
  private abortController: AbortController | null = null;

  private audioCtxProvider: (() => AudioContext | null) | null = null;
  private refDestinationProvider: (() => AudioNode | null) | null = null;

  public attachAudioReferenceSink(
    audioCtxProvider: () => AudioContext | null,
    refDestinationProvider: () => AudioNode | null
  ): void {
    this.audioCtxProvider = audioCtxProvider;
    this.refDestinationProvider = refDestinationProvider;
  }

  public getCacheCount(): number {
    return this.memoryCache.size;
  }

  public async clearCache(): Promise<void> {
    this.memoryCache.clear();
    if (typeof caches !== 'undefined') {
      try {
        await caches.delete(CACHE_NAME);
      } catch {
        // Ignore Cache API restriction
      }
    }
  }

  public buildCacheKey(cfg: Pick<TtsSpeakConfig, 'language' | 'genderMode' | 'rate' | 'fluentText'>): string {
    return `${cfg.language}:${cfg.genderMode}:${cfg.rate.toFixed(2)}:${cfg.fluentText}`;
  }

  public seedCachedAudio(
    cfg: Pick<TtsSpeakConfig, 'language' | 'genderMode' | 'rate' | 'fluentText'>,
    audioBytes: ArrayBuffer
  ): void {
    const key = this.buildCacheKey(cfg);
    this.memoryCache.set(key, audioBytes.slice(0));
  }

  public async speak(config: TtsSpeakConfig, callbacks: TtsPlaybackCallbacks): Promise<void> {
    this.cancel(true);
    this.activeToken += 1;
    const token = this.activeToken;

    const shouldTryNeural =
      config.ttsMode !== 'os_natural' &&
      (config.neuralTtsUrl.trim().length > 0 || this.memoryCache.has(this.buildCacheKey(config)));

    if (shouldTryNeural) {
      const playedNeural = await this.tryPlayNeuralOrCached(config, token, callbacks);
      if (playedNeural || token !== this.activeToken) {
        return;
      }
    }

    if (token !== this.activeToken) return;
    this.playOsNaturalVoice(config, token, callbacks);
  }

  private async tryPlayNeuralOrCached(
    config: TtsSpeakConfig,
    token: number,
    callbacks: TtsPlaybackCallbacks
  ): Promise<boolean> {
    const key = this.buildCacheKey(config);
    let audioBufferBytes = this.memoryCache.get(key) ?? null;
    let sourceTag: 'CACHE' | 'NEURAL_EDGE' = 'CACHE';

    // Check Cache API if not in memory
    if (!audioBufferBytes && typeof caches !== 'undefined') {
      try {
        const cache = await caches.open(CACHE_NAME);
        const cachedResp = await cache.match(`https://vayulog.local/tts/${encodeURIComponent(key)}`);
        if (cachedResp) {
          audioBufferBytes = await cachedResp.arrayBuffer();
          this.memoryCache.set(key, audioBufferBytes.slice(0));
        }
      } catch {
        // Ignore Cache API errors
      }
    }

    // Fetch from Neural TTS Edge Endpoint if not cached
    if (!audioBufferBytes && config.neuralTtsUrl.trim().length > 0) {
      try {
        this.abortController = new AbortController();
        const resp = await fetch(config.neuralTtsUrl.trim(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: this.abortController.signal,
          body: JSON.stringify({
            text: config.fluentText,
            language: config.language,
            gender: config.genderMode,
            rate: config.rate,
          }),
        });
        if (resp.ok) {
          audioBufferBytes = await resp.arrayBuffer();
          sourceTag = 'NEURAL_EDGE';
          this.memoryCache.set(key, audioBufferBytes.slice(0));

          if (typeof caches !== 'undefined') {
            try {
              const cache = await caches.open(CACHE_NAME);
              await cache.put(
                `https://vayulog.local/tts/${encodeURIComponent(key)}`,
                new Response(audioBufferBytes.slice(0), {
                  headers: { 'Content-Type': resp.headers.get('Content-Type') || 'audio/wav' },
                })
              );
            } catch {
              // Ignore Cache API quota errors
            }
          }
        }
      } catch {
        // Fall through cleanly to OS Natural Voice fallback
        return false;
      }
    }

    if (!audioBufferBytes || token !== this.activeToken) {
      return false;
    }

    const ctx = this.getOrCreatePlaybackContext();
    if (!ctx) return false;

    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      const decoded = await ctx.decodeAudioData(audioBufferBytes.slice(0));
      if (token !== this.activeToken) return true;

      const src = ctx.createBufferSource();
      src.buffer = decoded;
      src.playbackRate.value = config.rate || 1.0;
      src.connect(ctx.destination);

      // Route exact playback signal into AudioWorklet input 1 for NLMS echo cancellation
      const refSink = this.refDestinationProvider?.();
      if (refSink) {
        try {
          src.connect(refSink);
        } catch {
          // Reference sink might belong to another context if mic wasn't started yet
        }
      }

      src.onended = () => {
        if (token !== this.activeToken) return;
        this.activeSourceNode = null;
        callbacks.onEnd();
      };

      this.activeSourceNode = src;
      callbacks.onStart(sourceTag);
      src.start(0);
      return true;
    } catch {
      return false;
    }
  }

  private getOrCreatePlaybackContext(): AudioContext | null {
    const provided = this.audioCtxProvider?.();
    if (provided) return provided;
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    return new AudioCtx();
  }

  private playOsNaturalVoice(
    config: TtsSpeakConfig,
    token: number,
    callbacks: TtsPlaybackCallbacks
  ): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      callbacks.onStart('OS_NATURAL');
      return;
    }

    const wasSpeaking = window.speechSynthesis.speaking;
    window.speechSynthesis.cancel();

    const dispatch = () => {
      if (token !== this.activeToken) return;

      const utterance = new SpeechSynthesisUtterance(config.fluentText);
      const voices = window.speechSynthesis.getVoices();
      const chosen = selectSpeechVoice(voices, config);

      if (chosen.voice) {
        utterance.voice = chosen.voice;
        utterance.lang = chosen.voice.lang || config.language;
      } else {
        utterance.lang = config.language || 'en-IN';
      }
      utterance.rate = config.rate || 1.0;
      utterance.pitch = chosen.pitch;

      utterance.onstart = () => {
        if (token !== this.activeToken) return;
        callbacks.onStart('OS_NATURAL');
      };
      utterance.onend = () => {
        if (token !== this.activeToken) return;
        this.clearChromeKeepAlive();
        callbacks.onEnd();
      };
      utterance.onerror = () => {
        if (token !== this.activeToken) return;
        this.clearChromeKeepAlive();
        callbacks.onError();
      };

      callbacks.onStart('OS_NATURAL');
      window.speechSynthesis.speak(utterance);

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

    if (wasSpeaking) {
      this.pendingSpeakTimerId = window.setTimeout(dispatch, 30);
    } else {
      dispatch();
    }
  }

  public cancel(silent = false): void {
    this.activeToken += 1;
    this.clearPendingSpeakTimer();
    this.clearChromeKeepAlive();

    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }

    if (this.activeSourceNode) {
      try {
        this.activeSourceNode.onended = null;
        this.activeSourceNode.stop();
        this.activeSourceNode.disconnect();
      } catch {
        // Ignore already stopped
      }
      this.activeSourceNode = null;
    }

    if (!silent && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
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
