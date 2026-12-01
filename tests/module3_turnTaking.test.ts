import { describe, expect, it } from 'vitest';
import {
  COMPLETE_SILENCE_WINDOW_MS,
  evaluateSyntacticEndpointing,
  INCOMPLETE_SILENCE_WINDOW_MS,
} from '../src/voice/turnTaking';

/**
 * Strict Tests for Module 3: Dynamic Turn-Taking & Syntactic Endpointing
 * Paper: Skantze (Computer Speech & Language, 2020)
 */
describe('Module 3: Syntactic Endpointing (Skantze, 2020)', () => {
  it.each([
    'LG 1.5 ton split AC topped up to',
    'Technician replaced outdoor capacitor',
    'Customer paid',
    'R32 gas 115 PSI and',
    'Gas top up pannen aana',
    'PCB relay change kiya aur',
    'Gas topped up to 115',
  ])('extends silence window to 2200 ms on incomplete syntactic cue: "%s"', (utterance) => {
    const decision = evaluateSyntacticEndpointing(utterance);
    expect(decision.status).toBe('INCOMPLETE_CUE');
    expect(decision.silenceWindowMs).toBe(INCOMPLETE_SILENCE_WINDOW_MS);
    expect(decision.silenceWindowMs).toBe(2200);
  });

  it.each([
    'Customer paid 1800 via GPay',
    'R32 gas topped up to 115 PSI',
    'Confirm',
    'Aama',
    'Haan',
    'Customer 1800 GPay pannanga',
    'PCB relay change kiya',
  ])('triggers fast 750 ms endpointing on complete slot phrase: "%s"', (utterance) => {
    const decision = evaluateSyntacticEndpointing(utterance);
    expect(decision.status).toBe('COMPLETE_SLOT_PHRASE');
    expect(decision.silenceWindowMs).toBe(COMPLETE_SILENCE_WINDOW_MS);
    expect(decision.silenceWindowMs).toBe(750);
  });
});
