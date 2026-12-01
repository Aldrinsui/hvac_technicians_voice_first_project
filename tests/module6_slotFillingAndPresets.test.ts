import { describe, expect, it } from 'vitest';
import { SIMULATION_PRESETS } from '../src/data/testPresets';
import { correctAsrNBest } from '../src/nlp/asrErrorCorrection';
import { computeSlotFillingF1, extractSlotsDeterministic } from '../src/nlp/slotExtractor';
import {
  createInitialDialogueEngineState,
  processTurnInDialogueEngine,
} from '../src/state/dialogueEngine';
import {
  commitJobCardSideEffects,
  DEFAULT_VAN_INVENTORY,
} from '../src/state/inventoryStore';

/**
 * Strict Tests for Module 6: Task-Oriented Slot Extraction, Targeted Slice Recovery,
 * Slot-Filling F1 Eval & Inventory/Warranty Commit Side Effects
 * Papers: Qin et al. (2023) & Yang, Stolcke, & Heck (2025)
 */
describe('Module 6: Slot Extraction, Targeted Recovery & End-to-End Presets', () => {
  it('achieves F1 >= 0.95 on Preset 1 (Clean Tanglish)', async () => {
    const preset1 = SIMULATION_PRESETS[0];
    const correction = await correctAsrNBest(preset1.hypotheses, { forceLocal: true });
    const extraction = extractSlotsDeterministic(
      correction.correctedText,
      preset1.asrConfidence,
      'CAPTURE'
    );
    const outcome = processTurnInDialogueEngine(
      createInitialDialogueEngineState(),
      extraction,
      preset1.asrConfidence
    );

    const f1 = computeSlotFillingF1(outcome.state.stableJobCardState, preset1.groundTruth);
    expect(f1.f1).toBeGreaterThanOrEqual(0.95);
    expect(outcome.state.phase).toBe('CONFIRMATION');
  });

  it('triggers targeted missing-slice prompt ONLY on Preset 2 (Noisy Hinglish + Missing Amount)', async () => {
    const preset2 = SIMULATION_PRESETS[1];
    const correction = await correctAsrNBest(preset2.hypotheses, { forceLocal: true });
    const extraction = extractSlotsDeterministic(
      correction.correctedText,
      preset2.asrConfidence,
      'CAPTURE'
    );
    const step1 = processTurnInDialogueEngine(
      createInitialDialogueEngineState(),
      extraction,
      preset2.asrConfidence
    );

    expect(step1.state.phase).toBe('CAPTURE');
    expect(step1.ttsUtterance?.text).toContain('service amount');
    expect(step1.state.stableJobCardState.brand).toBe('Voltas');
    expect(step1.state.stableJobCardState.pressurePsi).toBe(125);
    expect(step1.state.stableJobCardState.partReplaced).toBe('PCB Relay');

    // Follow-up slice completes missing amount without re-speaking brand/PSI
    const followUp = extractSlotsDeterministic('Service charge 2200 Cash', 0.94, 'CAPTURE');
    const step2 = processTurnInDialogueEngine(step1.state, followUp, 0.94);

    expect(step2.state.phase).toBe('CONFIRMATION');
    expect(step2.state.stableJobCardState.brand).toBe('Voltas');
    expect(step2.state.stableJobCardState.serviceChargeInr).toBe(2200);
    expect(step2.state.stableJobCardState.paymentMode).toBe('Cash');
  });

  it('deducts van stock, queues distributor warranty claim, and builds WhatsApp receipt on commit', async () => {
    const preset1 = SIMULATION_PRESETS[0];
    const correction = await correctAsrNBest(preset1.hypotheses, { forceLocal: true });
    const extraction = extractSlotsDeterministic(correction.correctedText, 0.94, 'CAPTURE');
    const step1 = processTurnInDialogueEngine(
      createInitialDialogueEngineState(),
      extraction,
      0.94
    );

    const confirmStep = processTurnInDialogueEngine(
      step1.state,
      extractSlotsDeterministic('Confirm', 0.95, 'CONFIRMATION'),
      0.95
    );
    expect(confirmStep.shouldCommitSideEffects).toBe(true);

    const initialCapQty = DEFAULT_VAN_INVENTORY.find((i) => i.id === 'inv-cap')!.quantity;
    const initialR32Qty = DEFAULT_VAN_INVENTORY.find((i) => i.id === 'inv-r32')!.quantity;

    const commitRes = commitJobCardSideEffects(
      confirmStep.state.stableJobCardState,
      DEFAULT_VAN_INVENTORY,
      [],
      []
    );

    const nextCapQty = commitRes.nextInventory.find((i) => i.id === 'inv-cap')!.quantity;
    const nextR32Qty = commitRes.nextInventory.find((i) => i.id === 'inv-r32')!.quantity;

    expect(nextCapQty).toBe(initialCapQty - 1);
    expect(nextR32Qty).toBe(initialR32Qty - 1);
    expect(commitRes.newClaim).not.toBeNull();
    expect(commitRes.newClaim?.brand).toBe('LG');
    expect(commitRes.newClaim?.partReplaced).toBe('Outdoor Capacitor');
    expect(commitRes.completedJob.receiptText).toContain('VayuLog AC Service Receipt');
    expect(commitRes.completedJob.receiptText).toContain('₹1,800');
  });
});
