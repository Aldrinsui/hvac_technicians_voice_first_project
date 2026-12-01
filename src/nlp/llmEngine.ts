import type {
  ConversationTurn,
  DialoguePhase,
  LlmEngineConfig,
  LlmProvider,
  LlmTurnResult,
  StableJobCardState,
} from '../types/dialogue';
import { getIndianLanguageProfile, type IndianLanguageCode } from '../data/indianLanguages';

const LLM_CONFIG_STORAGE_KEY = 'vayulog_llm_config_v1';

export const LLM_PROVIDER_PRESETS: Record<
  LlmProvider,
  { label: string; baseUrl: string; defaultModel: string; needsKey: boolean; hint: string }
> = {
  smart_local: {
    label: 'Built-in Human Dialogue Engine (Zero Setup)',
    baseUrl: '',
    defaultModel: 'vayulog-conversational-v2',
    needsKey: false,
    hint: 'Instant local multi-turn regional conversation across 13 Indian languages, zero network latency.',
  },
  ollama: {
    label: 'Ollama Local LLM (Llama / Qwen / Gemma — Free)',
    baseUrl: 'http://localhost:11434/api/chat',
    defaultModel: 'qwen2.5:3b',
    needsKey: false,
    hint: 'Runs 100% locally via Ollama. Recommended: qwen2.5:3b, gemma3:4b, or llama3.2. Run with OLLAMA_ORIGINS="*" ollama serve for browser access.',
  },
  gemini: {
    label: 'Google Gemini (2.0 / 2.5 Flash)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.0-flash',
    needsKey: true,
    hint: 'Fast multilingual Gemini Flash for Tamil/Hindi/English code-mixed speech.',
  },
  groq: {
    label: 'Groq Cloud (Ultra-Fast Llama / Qwen)',
    baseUrl: 'https://api.groq.com/openai/v1/chat/completions',
    defaultModel: 'llama-3.3-70b-versatile',
    needsKey: true,
    hint: 'Sub-300ms OpenAI-compatible inference using your Groq API key.',
  },
  openai_compat: {
    label: 'OpenAI / OpenRouter / Sarvam / vLLM Custom',
    baseUrl: 'https://api.openai.com/v1/chat/completions',
    defaultModel: 'gpt-4o-mini',
    needsKey: true,
    hint: 'Works with any OpenAI-compatible /v1/chat/completions endpoint (OpenRouter, Sarvam, LM Studio, Together).',
  },
};

export function getEnvDefaultLlmConfig(): LlmEngineConfig {
  const env = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : undefined;
  const geminiKey = (env?.VITE_GEMINI_API_KEY as string | undefined)?.trim() ?? '';
  const customProvider = (env?.VITE_LLM_PROVIDER as LlmProvider | undefined) ?? undefined;
  const customBaseUrl = (env?.VITE_LLM_BASE_URL as string | undefined)?.trim() ?? '';
  const customModel = (env?.VITE_LLM_MODEL as string | undefined)?.trim() ?? '';
  const customKey = (env?.VITE_LLM_API_KEY as string | undefined)?.trim() ?? '';

  if (customProvider && LLM_PROVIDER_PRESETS[customProvider]) {
    const preset = LLM_PROVIDER_PRESETS[customProvider];
    return {
      provider: customProvider,
      baseUrl: customBaseUrl || preset.baseUrl,
      model: customModel || preset.defaultModel,
      apiKey: customKey || geminiKey,
      temperature: 0.72,
    };
  }

  if (geminiKey) {
    const preset = LLM_PROVIDER_PRESETS.gemini;
    return {
      provider: 'gemini',
      baseUrl: preset.baseUrl,
      model: preset.defaultModel,
      apiKey: geminiKey,
      temperature: 0.72,
    };
  }

  const preset = LLM_PROVIDER_PRESETS.smart_local;
  return {
    provider: 'smart_local',
    baseUrl: preset.baseUrl,
    model: preset.defaultModel,
    apiKey: '',
    temperature: 0.72,
  };
}

export function loadLlmConfig(): LlmEngineConfig {
  const fallback = getEnvDefaultLlmConfig();
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return fallback;
    }
    const raw = window.localStorage.getItem(LLM_CONFIG_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<LlmEngineConfig>;
    const provider =
      parsed.provider && LLM_PROVIDER_PRESETS[parsed.provider] ? parsed.provider : fallback.provider;
    const preset = LLM_PROVIDER_PRESETS[provider];
    return {
      provider,
      baseUrl: typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim() ? parsed.baseUrl : preset.baseUrl,
      model: typeof parsed.model === 'string' && parsed.model.trim() ? parsed.model : preset.defaultModel,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : fallback.apiKey,
      temperature: typeof parsed.temperature === 'number' ? parsed.temperature : 0.72,
    };
  } catch {
    return fallback;
  }
}

export function saveLlmConfig(config: LlmEngineConfig): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LLM_CONFIG_STORAGE_KEY, JSON.stringify(config));
    }
  } catch {
    // ignore storage errors
  }
}

export function buildHumanCompanionSystemPrompt(params: {
  language: IndianLanguageCode;
  phase: DialoguePhase;
  card: StableJobCardState;
}): string {
  const langProfile = getIndianLanguageProfile(params.language);
  return [
    'You are VayuLog — NOT a stiff corporate chatbot, NOT a form wizard. You are a warm, witty, experienced Indian senior HVAC field buddy talking over a hands-free neckband while the technician works outdoors/on rooftops.',
    `Speak naturally in everyday spoken ${langProfile.name} (${langProfile.code}) matching how real field technicians talk to close colleagues (colloquial words, warm casual tone, contractions, zero textbook stiffness).`,
    'ANTI-AI STYLE RULES (CRITICAL):',
    '- NEVER say "How can I assist you?", "I understand", "As an AI", "I am here to help", or "Please provide brand, PSI, and service fee".',
    '- Follow through naturally on whatever they actually just talked about (life, food/tea, heat/weather, fatigue, traffic, jokes, customer trouble, compressor/cooling issues, refrigerant norms, or work).',
    '- Ask natural follow-up questions like a person would, 1 to 2 short spoken sentences max so it feels crisp on voice.',
    '- Only mention job-card details when relevant or casually offered by the technician; never turn small talk into a form interrogation.',
    `Current session context: phase=${params.phase}, capturedJobCard=${JSON.stringify({
      brand: params.card.brand,
      tonnage: params.card.tonnage,
      acType: params.card.acType,
      refrigerant: params.card.refrigerant,
      pressurePsi: params.card.pressurePsi,
      partReplaced: params.card.partReplaced,
      serviceChargeInr: params.card.serviceChargeInr,
      paymentMode: params.card.paymentMode,
    })}.`,
  ].join('\n');
}

function buildOpenAiMessages(
  systemPrompt: string,
  history: ConversationTurn[],
  utteranceText: string
): Array<{ role: 'system' | 'user' | 'assistant'; content: string }> {
  const turns = history.slice(-8).map((t) => ({
    role: (t.role === 'tech' ? 'user' : 'assistant') as 'user' | 'assistant',
    content: t.text,
  }));
  return [
    { role: 'system', content: systemPrompt },
    ...turns,
    { role: 'user', content: utteranceText },
  ];
}

function cleanLlmReply(raw: string): string {
  return raw
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/^(?:VayuLog|Assistant)\s*:\s*/i, '')
    .trim();
}

export async function runLlmConversationalTurn(params: {
  config: LlmEngineConfig;
  utteranceText: string;
  language: IndianLanguageCode;
  phase: DialoguePhase;
  card: StableJobCardState;
  history: ConversationTurn[];
  timeoutMs?: number;
}): Promise<LlmTurnResult | null> {
  const { config, utteranceText, language, phase, card, history, timeoutMs = 8000 } = params;

  if (config.provider === 'smart_local') {
    return null;
  }

  const preset = LLM_PROVIDER_PRESETS[config.provider];
  if (preset.needsKey && !config.apiKey.trim()) {
    return null;
  }

  const startMs = Date.now();
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer =
    controller !== null ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const systemPrompt = buildHumanCompanionSystemPrompt({ language, phase, card });

    if (config.provider === 'gemini') {
      const base = (config.baseUrl || preset.baseUrl).replace(/\/+$/, '');
      const model = config.model || preset.defaultModel;
      const endpoint = `${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(
        config.apiKey.trim()
      )}`;

      const contents = [
        ...history.slice(-8).map((t) => ({
          role: t.role === 'tech' ? 'user' : 'model',
          parts: [{ text: t.text }],
        })),
        { role: 'user', parts: [{ text: utteranceText }] },
      ];

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller?.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          generationConfig: {
            temperature: config.temperature ?? 0.72,
            maxOutputTokens: 160,
          },
        }),
      });

      if (!res.ok) return null;
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = cleanLlmReply(data.candidates?.[0]?.content?.parts?.[0]?.text ?? '');
      if (!text) return null;

      return {
        reply: text,
        providerUsed: config.provider,
        modelUsed: model,
        latencyMs: Math.max(1, Date.now() - startMs),
      };
    }

    if (config.provider === 'ollama') {
      const endpoint = config.baseUrl || preset.baseUrl;
      const model = config.model || preset.defaultModel;
      const messages = buildOpenAiMessages(systemPrompt, history, utteranceText);

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller?.signal,
        body: JSON.stringify({
          model,
          stream: false,
          messages,
          options: {
            temperature: config.temperature ?? 0.72,
            num_predict: 140,
          },
        }),
      });

      if (!res.ok) return null;
      const data = (await res.json()) as {
        message?: { content?: string };
        response?: string;
      };
      const text = cleanLlmReply(data.message?.content ?? data.response ?? '');
      if (!text) return null;

      return {
        reply: text,
        providerUsed: 'ollama',
        modelUsed: model,
        latencyMs: Math.max(1, Date.now() - startMs),
      };
    }

    // Groq or OpenAI-compatible (/v1/chat/completions)
    const endpoint = config.baseUrl || preset.baseUrl;
    const model = config.model || preset.defaultModel;
    const messages = buildOpenAiMessages(systemPrompt, history, utteranceText);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (config.apiKey.trim()) {
      headers.Authorization = `Bearer ${config.apiKey.trim()}`;
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      signal: controller?.signal,
      body: JSON.stringify({
        model,
        messages,
        temperature: config.temperature ?? 0.72,
        max_tokens: 160,
      }),
    });

    if (!res.ok) return null;
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = cleanLlmReply(data.choices?.[0]?.message?.content ?? '');
    if (!text) return null;

    return {
      reply: text,
      providerUsed: config.provider,
      modelUsed: model,
      latencyMs: Math.max(1, Date.now() - startMs),
    };
  } catch {
    return null;
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

export async function testLlmConnection(
  config: LlmEngineConfig,
  language: IndianLanguageCode = 'en-IN'
): Promise<{ ok: boolean; latencyMs: number; message: string; sampleReply?: string }> {
  const start = Date.now();
  if (config.provider === 'smart_local') {
    return {
      ok: true,
      latencyMs: 1,
      message: 'Built-in Human Dialogue Engine is active (zero latency, offline ready).',
      sampleReply:
        language === 'ta-IN'
          ? 'ரெடியா இருக்கேன் பா, சொல்லுங்க!'
          : 'All set and ready to talk whenever you are!',
    };
  }

  const preset = LLM_PROVIDER_PRESETS[config.provider];
  if (preset.needsKey && !config.apiKey.trim()) {
    return {
      ok: false,
      latencyMs: 0,
      message: `${preset.label} needs an API key first.`,
    };
  }

  const res = await runLlmConversationalTurn({
    config,
    utteranceText: language === 'ta-IN' ? 'எப்படி இருக்கீங்க?' : 'Hey, how is it going?',
    language,
    phase: 'CAPTURE',
    card: {
      brand: null,
      tonnage: null,
      acType: null,
      refrigerant: null,
      pressurePsi: null,
      partReplaced: null,
      serviceChargeInr: null,
      paymentMode: null,
      warrantyFlag: false,
      confidence: {
        brand: 0,
        tonnage: 0,
        acType: 0,
        refrigerant: 0,
        pressurePsi: 0,
        partReplaced: 0,
        serviceChargeInr: 0,
        paymentMode: 0,
        warrantyFlag: 0,
      },
      lastPatchedSlots: [],
      updatedAt: Date.now(),
    },
    history: [],
    timeoutMs: 9000,
  });

  const latencyMs = Math.max(1, Date.now() - start);
  if (!res) {
    return {
      ok: false,
      latencyMs,
      message:
        config.provider === 'ollama'
          ? `Could not reach Ollama at ${config.baseUrl}. Start it with OLLAMA_ORIGINS="*" ollama serve`
          : `Connection failed for ${preset.label} (${config.model}). Check URL, model name, and API key.`,
    };
  }

  return {
    ok: true,
    latencyMs: res.latencyMs,
    message: `Connected to ${config.model} (${res.latencyMs} ms)`,
    sampleReply: res.reply,
  };
}
