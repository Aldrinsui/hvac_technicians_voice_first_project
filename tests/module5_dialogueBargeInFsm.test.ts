import { describe, expect, it, vi } from 'vitest';
import {
  buildConfirmationUtterance,
  createInitialDialogueEngineState,
  handleIntentionalBargeInPreemption,
  processTurnInDialogueEngine,
} from '../src/state/dialogueEngine';
import { extractSlotsDeterministic } from '../src/nlp/slotExtractor';
import type { BargeInDecision } from '../src/types/dialogue';
import { IDLE_ACOUSTIC_FEATURES } from '../src/data/testPresets';

/**
 * Strict Tests for Module 5: State Decoupling, Speech-Over-Synthesis Priority & 4-Phase FSM
 * Paper: Dhaval Hemant Shah
 */
describe('Module 5: Dialogue Barge-In FSM & State Decoupling (Shah)', () => {
  it('strictly decouples stableJobCardState from instantaneousResponsePlan on TTS preemption', () => {
    const initial = createInitialDialogueEngineState();
    const extraction = extractSlotsDeterministic(
      'LG 1.5 Ton split AC R32 115 PSI outdoor Capacitor replaced 1800 UPI',
      0.92,
      'CAPTURE'
    );
    const afterCapture = processTurnInDialogueEngine(initial, extraction, 0.92);
    expect(afterCapture.state.phase).toBe('CONFIRMATION');

    const snapshotBeforeBargeIn = structuredClone(afterCapture.state.stableJobCardState);
    const cancelSpy = vi.fn();

    const intentionalDecision: BargeInDecision = {
      bargeInScore: 0.89,
      isIntentionalBargeIn: true,
      threshold: 0.72,
      reason: 'Intentional vocal speech + keyword change',
      acousticScore: 0.88,
      contextScore: 0.92,
      features: IDLE_ACOUSTIC_FEATURES,
      timestamp: Date.now(),
    };

    const preempted = handleIntentionalBargeInPreemption(
      afterCapture.state,
      intentionalDecision,
      cancelSpy
    );

    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(preempted.instantaneousResponsePlan.status).toBe('INTERRUPTED');
    expect(preempted.lastBargeInLatencyMs).not.toBeNull();
    // CRITICAL INVARIANT: stableJobCardState MUST NOT be mutated or cleared by barge-in
    expect(preempted.stableJobCardState).toEqual(snapshotBeforeBargeIn);
  });

  it('keeps CONFIRMATION utterances strictly < 15 words with explicit interrupt invitation', () => {
    const initial = createInitialDialogueEngineState();
    const extraction = extractSlotsDeterministic(
      'Blue Star 1.5 Ton Inverter Split AC R410A 125 PSI Outdoor Fan Motor 2400 UPI',
      0.94,
      'CAPTURE'
    );
    const outcome = processTurnInDialogueEngine(initial, extraction, 0.94);
    const utterance = buildConfirmationUtterance(outcome.state.stableJobCardState);
    const wordCount = utterance.trim().split(/\s+/).length;

    expect(wordCount).toBeLessThan(15);
    expect(utterance.toLowerCase()).toContain('change');
    expect(utterance.toLowerCase()).toContain('confirm');
  });

  it('executes localized JSON patch in CONFIGURATION without wiping existing slots (Preset 3)', () => {
    const initial = createInitialDialogueEngineState();
    const captureRes = processTurnInDialogueEngine(
      initial,
      extractSlotsDeterministic(
        'LG 1.5 Ton split AC R32 115 PSI Outdoor Capacitor 1800 UPI',
        0.92,
        'CAPTURE'
      ),
      0.92
    );

    const patchExtraction = extractSlotsDeterministic(
      'Change gas to 120 PSI',
      0.93,
      captureRes.state.phase
    );
    const patched = processTurnInDialogueEngine(captureRes.state, patchExtraction, 0.93);

    expect(patched.state.phase).toBe('CONFIGURATION');
    expect(patched.state.stableJobCardState.pressurePsi).toBe(120);
    expect(patched.state.stableJobCardState.lastPatchedSlots).toEqual(['pressurePsi']);
    // All other slots preserved intact
    expect(patched.state.stableJobCardState.brand).toBe('LG');
    expect(patched.state.stableJobCardState.tonnage).toBe('1.5 Ton');
    expect(patched.state.stableJobCardState.serviceChargeInr).toBe(1800);
    expect(patched.state.stableJobCardState.paymentMode).toBe('UPI');
    expect(patched.state.stableJobCardState.partReplaced).toBe('Outdoor Capacitor');
    // Delta-only readback
    expect(patched.ttsUtterance?.text).toContain('Updated to 120 PSI');
    expect(patched.shouldCommitSideEffects).toBe(false);
  });

  it('enforces Conservative Intervention Policy during FINAL_COMMIT for ambiguous/low-conf speech (Preset 4)', () => {
    const initial = createInitialDialogueEngineState();
    const captureRes = processTurnInDialogueEngine(
      initial,
      extractSlotsDeterministic(
        'LG 1.5 Ton split AC R32 115 PSI Outdoor Capacitor 1800 UPI',
        0.92,
        'CAPTURE'
      ),
      0.92
    );

    const finalCommitState = {
      ...captureRes.state,
      phase: 'FINAL_COMMIT' as const,
    };

    const ambiguousExtraction = extractSlotsDeterministic(
      'uh wait maybe cancel or send background chatter',
      0.58,
      'FINAL_COMMIT'
    );
    const guarded = processTurnInDialogueEngine(finalCommitState, ambiguousExtraction, 0.58);

    expect(guarded.shouldCommitSideEffects).toBe(false);
    expect(guarded.state.needsDisambiguation).toBe(true);
    expect(guarded.ttsUtterance?.text).toBe('Did you mean cancel or send the ₹1,800 bill?');

    // Now explicit high-confidence Confirm succeeds
    const confirmExtraction = extractSlotsDeterministic('Confirm', 0.96, 'FINAL_COMMIT');
    const committed = processTurnInDialogueEngine(guarded.state, confirmExtraction, 0.96);
    expect(committed.shouldCommitSideEffects).toBe(true);
    expect(committed.state.readyToCommit).toBe(true);
  });
});
