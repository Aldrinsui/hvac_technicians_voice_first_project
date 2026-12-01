import { describe, expect, it } from 'vitest';
import { detectIndianLanguageFromText } from '../src/data/indianLanguages';
import { extractSlotsDeterministic } from '../src/nlp/slotExtractor';
import {
  createInitialDialogueEngineState,
  processTurnInDialogueEngine,
} from '../src/state/dialogueEngine';

describe('Natural Conversational Follow-Through (No Robotic Form Redirects)', () => {
  it('answers Tamil casual greeting naturally and follows through without demanding form fields', () => {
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
    expect(step1.ttsUtterance?.text).toContain('நல்லா இருக்கேன்');
    expect(step1.ttsUtterance?.text).not.toContain('ஏசி பிராண்ட் மற்றும் கேஸ் பிரஷர்');

    // Follow-up turn from technician answering the assistant's greeting question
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
    expect(step2.ttsUtterance?.text).toMatch(/சூப்பர்|சொல்லுங்க/);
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
    expect(outcome.ttsUtterance?.text).toMatch(/கேஸ் பிரஷர்|ஃபில்டர்/);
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
    expect(hiOutcome.ttsUtterance?.text).toContain('बढ़िया हूँ');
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
    expect(followUp.ttsUtterance?.text).toContain('holding this draft');
  });
});
