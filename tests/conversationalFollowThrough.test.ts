import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectIndianLanguageFromText } from '../src/data/indianLanguages';
import {
  buildNaturalConversationalReply,
  classifyConversationalTopic,
} from '../src/nlp/conversationalResponder';
import { runLlmConversationalTurn, testLlmConnection } from '../src/nlp/llmEngine';
import { extractSlotsDeterministic } from '../src/nlp/slotExtractor';
import {
  createInitialDialogueEngineState,
  createInitialJobCardState,
  processTurnInDialogueEngine,
} from '../src/state/dialogueEngine';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Natural Conversational Follow-Through & Rich Human Dialogue', () => {
  it('answers Tamil casual greeting warmly without repeating itself or demanding form fields', () => {
    const initial = createInitialDialogueEngineState();
    const greeting = 'எப்படி இருக்கீங்க';
    const lang = detectIndianLanguageFromText(greeting)?.code ?? 'en-IN';
    expect(lang).toBe('ta-IN');

    const extract1 = extractSlotsDeterministic(greeting, 0.94, initial.phase);
    expect(extract1.detectedIntent).toBe('NONE');

    const step1 = processTurnInDialogueEngine(initial, extract1, 0.94, lang, {
      utteranceText: greeting,
      history: [],
    });

    expect(step1.state.phase).toBe('CAPTURE');
    expect(step1.turnKind).toBe('CONVERSATIONAL');
    expect(step1.ttsUtterance?.text).not.toContain('ஏசி பிராண்ட் மற்றும் கேஸ் பிரஷர்');
    expect(step1.ttsUtterance?.text).toMatch(/நல்லா|சூப்பரா|ஃப்ரெஷ்/);

    // Asking greeting again later should rotate cleanly to a fresh reply (anti-repeat)
    const stepAgain = processTurnInDialogueEngine(
      step1.state,
      extract1,
      0.94,
      'ta-IN',
      {
        utteranceText: greeting,
        history: [
          {
            id: 'a0',
            role: 'assistant',
            text: step1.ttsUtterance?.text ?? '',
            language: 'ta-IN',
            kind: 'CONVERSATIONAL',
            timestamp: 1,
          },
        ],
      }
    );
    expect(stepAgain.ttsUtterance?.text).not.toBe(step1.ttsUtterance?.text);

    // Follow-up turn from technician ("I'm doing good") follows through on assistant's question
    const replyText = 'நல்லா இருக்கேன்';
    const extract2 = extractSlotsDeterministic(replyText, 0.95, step1.state.phase);
    const step2 = processTurnInDialogueEngine(step1.state, extract2, 0.95, 'ta-IN', {
      utteranceText: replyText,
      history: [
        {
          id: 'u1',
          role: 'tech',
          text: greeting,
          language: 'ta-IN',
          kind: 'CONVERSATIONAL',
          timestamp: 1,
        },
        {
          id: 'a1',
          role: 'assistant',
          text: step1.ttsUtterance?.text ?? '',
          language: 'ta-IN',
          kind: 'CONVERSATIONAL',
          timestamp: 2,
        },
      ],
    });

    expect(step2.turnKind).toBe('CONVERSATIONAL');
    expect(step2.ttsUtterance?.text).toMatch(/சூப்பர்|நல்லது|சந்தோஷம்|செம|பா/);
  });

  it('handles everyday human life topics (chai, heat, fatigue, traffic, customers, identity)', () => {
    const card = createInitialJobCardState();

    expect(classifyConversationalTopic('டீ குடிச்சீங்களா?')).toBe('FOOD_CHAI');
    expect(classifyConversationalTopic('वெயில் ரொம்ப அதிகம் / so hot today')).toBe('WEATHER_HEAT');
    expect(classifyConversationalTopic('ரொம்ப டயர்டா இருக்கு பா')).toBe('TIRED_STRESS');
    expect(classifyConversationalTopic('கஸ்டமர் ரொம்ப பேரம் பேசுறாரு')).toBe('CUSTOMER_BANTER');
    expect(classifyConversationalTopic('நீ யாரு ஏஐ யா?')).toBe('IDENTITY_AI_CHECK');

    const foodReply = buildNaturalConversationalReply({
      utteranceText: 'Have you eaten lunch?',
      language: 'en-IN',
      phase: 'CAPTURE',
      card,
      history: [],
    });
    expect(foodReply.toLowerCase()).toMatch(/eat|lunch|chai|bite|water/);

    // Contextual negative follow-up ("not yet") when assistant asked about food
    const negativeFollow = buildNaturalConversationalReply({
      utteranceText: 'இன்னும் இல்ல பா',
      language: 'ta-IN',
      phase: 'CAPTURE',
      card,
      history: [
        {
          id: 'prev',
          role: 'assistant',
          text: 'நல்லா இருக்கேன் பா! நீங்க சாப்டீங்களா?',
          language: 'ta-IN',
          kind: 'CONVERSATIONAL',
          timestamp: 1,
        },
      ],
    });
    expect(negativeFollow).toMatch(/பசி|சாப்ட்டு/);
  });

  it('does not misclassify "no cooling" in Tamil ("கூலிங் இல்லை") as Cancel', () => {
    const initial = createInitialDialogueEngineState();
    const text = 'கூலிங் இல்லை பா';
    const extraction = extractSlotsDeterministic(text, 0.92, 'CAPTURE');
    expect(extraction.detectedIntent).not.toBe('CANCEL');

    const outcome = processTurnInDialogueEngine(initial, extraction, 0.92, 'ta-IN', {
      utteranceText: text,
      history: [],
    });

    expect(outcome.turnKind).toBe('CONVERSATIONAL');
    expect(outcome.ttsUtterance?.text).toMatch(/கேஸ்|ஃபில்டர்|பிரஷர்/);
  });

  it('answers R32 pressure diagnostic questions naturally in English and Hindi', () => {
    const initial = createInitialDialogueEngineState();

    const enQ = 'What should R32 pressure be in summer?';
    const enExtract = extractSlotsDeterministic(enQ, 0.93, 'CAPTURE');
    const enOutcome = processTurnInDialogueEngine(initial, enExtract, 0.93, 'en-IN', {
      utteranceText: enQ,
      history: [],
    });
    expect(enOutcome.turnKind).toBe('CONVERSATIONAL');
    expect(enOutcome.ttsUtterance?.text).toContain('110–125 PSI');

    const hiChat = 'कैसे हो भाई';
    const hiExtract = extractSlotsDeterministic(hiChat, 0.94, 'CAPTURE');
    const hiOutcome = processTurnInDialogueEngine(initial, hiExtract, 0.94, 'hi-IN', {
      utteranceText: hiChat,
      history: [],
    });
    expect(hiOutcome.turnKind).toBe('CONVERSATIONAL');
    expect(hiOutcome.ttsUtterance?.text).toMatch(/बढ़िया|मस्त|एकदम|फर्स्ट/);
  });

  it('follows through on conversational questions inside CONFIRMATION without repeating the canned readback', () => {
    const initial = createInitialDialogueEngineState();
    const jobExtract = extractSlotsDeterministic(
      'LG 1.5 Ton Split AC R32 115 PSI 1800 UPI',
      0.94,
      'CAPTURE'
    );
    const inConfirm = processTurnInDialogueEngine(initial, jobExtract, 0.94, 'en-IN');
    expect(inConfirm.state.phase).toBe('CONFIRMATION');

    const holdText = 'Hold on, checking one thing';
    const holdExtract = extractSlotsDeterministic(holdText, 0.92, 'CONFIRMATION');
    const followUp = processTurnInDialogueEngine(inConfirm.state, holdExtract, 0.92, 'en-IN', {
      utteranceText: holdText,
      history: [],
    });

    expect(followUp.state.phase).toBe('CONFIRMATION');
    expect(followUp.turnKind).toBe('CONVERSATIONAL');
    expect(followUp.ttsUtterance?.text).toContain('hold the draft');
  });

  it('supports Ollama, Groq/OpenAI-compatible, and Gemini LLM providers for live conversational dialogue', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('11434')) {
        return {
          ok: true,
          json: async () => ({
            message: { content: 'சூப்பர் பா, வெயில் எப்படி இருக்கு அண்ணா நகர்ல?' },
          }),
        };
      }
      if (url.includes('groq.com')) {
        return {
          ok: true,
          json: async () => ({
            choices: [{ message: { content: 'Haha crazy traffic today, grab some water first!' } }],
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: 'बढ़िया भाई, चाय पी या नहीं?' }] } }],
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const card = createInitialJobCardState();

    const ollamaRes = await runLlmConversationalTurn({
      config: {
        provider: 'ollama',
        baseUrl: 'http://localhost:11434/api/chat',
        model: 'qwen2.5:3b',
        apiKey: '',
        temperature: 0.72,
      },
      utteranceText: 'எப்படி இருக்கீங்க?',
      language: 'ta-IN',
      phase: 'CAPTURE',
      card,
      history: [],
    });
    expect(ollamaRes?.providerUsed).toBe('ollama');
    expect(ollamaRes?.reply).toContain('வெயில்');

    const groqRes = await runLlmConversationalTurn({
      config: {
        provider: 'groq',
        baseUrl: 'https://api.groq.com/openai/v1/chat/completions',
        model: 'llama-3.3-70b-versatile',
        apiKey: 'gsk_test_123',
        temperature: 0.72,
      },
      utteranceText: 'Stuck in traffic bro',
      language: 'en-IN',
      phase: 'CAPTURE',
      card,
      history: [],
    });
    expect(groqRes?.providerUsed).toBe('groq');
    expect(groqRes?.reply).toContain('traffic');

    const geminiCheck = await testLlmConnection(
      {
        provider: 'gemini',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
        model: 'gemini-2.0-flash',
        apiKey: 'AIza_test',
        temperature: 0.7,
      },
      'hi-IN'
    );
    expect(geminiCheck.ok).toBe(true);
    expect(geminiCheck.sampleReply).toContain('चाय');
  });
});
