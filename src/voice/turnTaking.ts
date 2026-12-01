import type { EndpointingDecision } from '../types/dialogue';
import { normalizeIndianRegionalText } from '../data/indianLanguages';

/**
 * Module 3: Dynamic Turn-Taking & Syntactic Endpointing
 *
 * Research Reference:
 * Skantze (Computer Speech & Language, 2020),
 * "Turn-taking in Conversational Systems and Human-Robot Interaction: A Review".
 *
 * Mechanism Implemented:
 * - Fixed silence timeouts prematurely cut off technicians when they pause mid-utterance
 *   to read a manifold gauge or inspect a capacitor label.
 * - Uses syntactic & pragmatic Turn-Relevance Place (TRP) cues:
 *   1. Incomplete syntactic cues (prepositions, trailing bare numbers without units,
 *      conjunctions like "and", "aana", "aur", unfinished phrases like "topped up to",
 *      "paid", "capacitor") -> extend silence window to 2200 ms.
 *   2. Syntactically complete slot phrases (e.g. "via GPay", "115 PSI", "Confirm",
 *      "Aama", "Haan", code-mixed verb closures like "pannanga", "kiya") -> fast
 *      endpointing at 750 ms.
 *   3. Neutral utterances -> balanced 1300 ms window.
 */

export const INCOMPLETE_SILENCE_WINDOW_MS = 2200;
export const COMPLETE_SILENCE_WINDOW_MS = 750;
export const NEUTRAL_SILENCE_WINDOW_MS = 1300;

const INCOMPLETE_PHRASE_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\btopped\s+up\s+to$/i, label: 'topped up to' },
  { pattern: /\bchange\s+gas\s+to$/i, label: 'change gas to' },
  { pattern: /\bpaid(?:\s+via|\s+by)?$/i, label: 'paid' },
  { pattern: /\b(?:to|for|via|with|at|by|from|into|of)$/i, label: 'preposition' },
  { pattern: /\b(?:and|or|but|then|aana|aur|phir|apparam|pinne|ani|tar|lekin|magar)\b$/i, label: 'conjunction' },
  { pattern: /\b(?:capacitor|kapasitar|relay|gas|pressure|amount|charge|brand|tonnage)$/i, label: 'dangling slot noun' },
  // Bare number without unit (e.g. "115", "1800", "1.5") at end of utterance
  { pattern: /(?:^|\s)\d+(?:\.\d+)?$/i, label: 'number without unit' },
];

const COMPLETE_PHRASE_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\b(?:via\s+)?(?:gpay|google\s*pay|upi|phonepe|paytm|cash|card)$/i, label: 'payment closure' },
  { pattern: /\b\d+(?:\.\d+)?\s*(?:psi|bar|ton|tons|rupees|inr|rs)$/i, label: 'number + unit' },
  { pattern: /\b(?:confirm|confirmed|send|cancel|aama|haan|sari|howdu|athe|ho|hoy|theek|ok|okay|done|yes|no|nahi|illai|ledu|illa|nako)$/i, label: 'explicit turn closure' },
  { pattern: /\b(?:pannanga|pannen|maathinen|kiya|kardiya|kar\s*diya|hogaya|ho\s*gaya|cheppandi|maadi|cheythu|replaced|logged)$/i, label: 'code-mixed verb closure' },
  { pattern: /\b(?:split\s+ac|window\s+ac|inverter(?:\s+ac)?|warranty(?:\s+claim)?)$/i, label: 'complete noun phrase' },
];

export function evaluateSyntacticEndpointing(transcript: string): EndpointingDecision {
  const normalized = normalizeIndianRegionalText(transcript);
  const cleaned = normalized.replace(/[.,!?]+$/, '').trim();

  if (!cleaned) {
    return {
      silenceWindowMs: INCOMPLETE_SILENCE_WINDOW_MS,
      status: 'INCOMPLETE_CUE',
      matchedCue: null,
      reason: 'Empty transcript — holding extended 2200 ms turn window',
    };
  }

  // Check incomplete cues first so dangling numbers ("topped up to 115") or
  // prepositions ("paid via") always hold the floor for 2200 ms.
  for (const rule of INCOMPLETE_PHRASE_PATTERNS) {
    if (rule.pattern.test(cleaned)) {
      return {
        silenceWindowMs: INCOMPLETE_SILENCE_WINDOW_MS,
        status: 'INCOMPLETE_CUE',
        matchedCue: rule.label,
        reason: `Incomplete syntactic cue (${rule.label}) — extending silence window to ${INCOMPLETE_SILENCE_WINDOW_MS} ms`,
      };
    }
  }

  for (const rule of COMPLETE_PHRASE_PATTERNS) {
    if (rule.pattern.test(cleaned)) {
      return {
        silenceWindowMs: COMPLETE_SILENCE_WINDOW_MS,
        status: 'COMPLETE_SLOT_PHRASE',
        matchedCue: rule.label,
        reason: `Syntactically complete TRP (${rule.label}) — fast endpointing at ${COMPLETE_SILENCE_WINDOW_MS} ms`,
      };
    }
  }

  return {
    silenceWindowMs: NEUTRAL_SILENCE_WINDOW_MS,
    status: 'NEUTRAL',
    matchedCue: null,
    reason: `Standard conversational pause — ${NEUTRAL_SILENCE_WINDOW_MS} ms window`,
  };
}
