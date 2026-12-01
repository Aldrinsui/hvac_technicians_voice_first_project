import type {
  BargeInDecision,
  ConversationTurn,
  DialoguePhase,
  DialogueTurnKind,
  InstantaneousResponsePlan,
  SlotExtractionResult,
  SlotName,
  StableJobCardState,
} from '../types/dialogue';
import {
  REQUIRED_SLOTS,
  SLOT_CONFIDENCE_THRESHOLD,
} from '../nlp/slotExtractor';
import {
  getIndianLanguageProfile,
  type IndianLanguageCode,
} from '../data/indianLanguages';
import {
  buildNaturalConversationalReply,
  buildNaturalMissingSlotReply,
} from '../nlp/conversationalResponder';

/**
 * Module 5: End-to-End Barge-In Architecture, State Decoupling & Phase-Dependent Policies
 *
 * Research Reference:
 * Dhaval Hemant Shah,
 * "Strategies for Handling Barge-in Interruptions in Conversational AI Interfaces".
 *
 * Mechanisms Implemented:
 * 1. Strict State Decoupling:
 *    - `stableJobCardState` (transactional job slots & confidence) and
 *      `instantaneousResponsePlan` (ephemeral TTS utterance queue) are stored
 *      separately. Interrupting TTS NEVER mutates or clears `stableJobCardState`.
 * 2. Speech-Over-Synthesis Priority:
 *    - Confirmed barge-in immediately executes `cancelSynthesis()`, records reaction
 *      latency (ms), and marks the response plan as `INTERRUPTED`.
 * 3. 4-Phase Finite State Machine:
 *    - `CAPTURE`: Permissive streaming slot extraction; targeted slice prompt for missing slots.
 *    - `CONFIGURATION`: Localized JSON patch on targeted slot(s) + delta-only readback.
 *    - `CONFIRMATION`: Short, interruptible readback (< 15 words) inviting edit or confirm.
 *    - `FINAL_COMMIT`: Conservative Intervention Policy blocking auto-commit whenever
 *      speech is ambiguous or confidence < 0.85, asking one minimal disambiguation question.
 */

export const FINAL_COMMIT_CONFIDENCE_FLOOR = 0.85;

export function createInitialJobCardState(): StableJobCardState {
  return {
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
  };
}

export function createIdleResponsePlan(): InstantaneousResponsePlan {
  return {
    utteranceId: 'idle',
    text: '',
    isInterruptible: true,
    status: 'IDLE',
    startedAt: null,
    interruptedAt: null,
  };
}

export interface DialogueEngineState {
  phase: DialoguePhase;
  stableJobCardState: StableJobCardState;
  instantaneousResponsePlan: InstantaneousResponsePlan;
  readyToCommit: boolean;
  needsDisambiguation: boolean;
  lastBargeInLatencyMs: number | null;
}

export interface EngineStepOutcome {
  state: DialogueEngineState;
  shouldCommitSideEffects: boolean;
  ttsUtterance: InstantaneousResponsePlan | null;
  turnKind: DialogueTurnKind;
}

export interface ConversationTurnContext {
  utteranceText?: string;
  history?: ConversationTurn[];
  assistantReplyOverride?: string | null;
}

export function createInitialDialogueEngineState(): DialogueEngineState {
  return {
    phase: 'CAPTURE',
    stableJobCardState: createInitialJobCardState(),
    instantaneousResponsePlan: createIdleResponsePlan(),
    readyToCommit: false,
    needsDisambiguation: false,
    lastBargeInLatencyMs: null,
  };
}

/**
 * Speech-Over-Synthesis Priority Preemption (Shah):
 * Immediately cancels TTS while guaranteeing ZERO mutation to `stableJobCardState`.
 */
export function handleIntentionalBargeInPreemption(
  engineState: DialogueEngineState,
  decision: BargeInDecision,
  cancelSynthesisFn: () => void,
  detectionStartMs?: number
): DialogueEngineState {
  if (!decision.isIntentionalBargeIn) {
    return engineState;
  }

  const beforeCancel = detectionStartMs ?? performance.now();
  cancelSynthesisFn();
  const reactionLatencyMs = Math.max(1, Math.round(performance.now() - beforeCancel));

  // CRITICAL INVARIANT (Shah): stableJobCardState is passed through untouched!
  return {
    ...engineState,
    instantaneousResponsePlan: {
      ...engineState.instantaneousResponsePlan,
      status: 'INTERRUPTED',
      interruptedAt: Date.now(),
    },
    lastBargeInLatencyMs: reactionLatencyMs,
  };
}

/**
 * Merge extracted slots into `stableJobCardState` without wiping existing valid slots.
 * Returns updated job card and list of patched field names.
 */
function mergeSlotsIntoJobCard(
  current: StableJobCardState,
  extraction: SlotExtractionResult
): { nextJobCard: StableJobCardState; changedSlots: SlotName[] } {
  const nextConfidence = { ...current.confidence };
  const nextCard: StableJobCardState = {
    ...current,
    confidence: nextConfidence,
  };
  const changedSlots: SlotName[] = [];

  const assign = <K extends SlotName>(
    key: K,
    value: StableJobCardState[K] | undefined,
    conf: number | undefined
  ) => {
    if (value !== undefined) {
      (nextCard[key] as StableJobCardState[K]) = value;
      nextConfidence[key] = conf ?? 0.9;
      changedSlots.push(key);
    }
  };

  assign('brand', extraction.slots.brand, extraction.confidence.brand);
  assign('tonnage', extraction.slots.tonnage, extraction.confidence.tonnage);
  assign('acType', extraction.slots.acType, extraction.confidence.acType);
  assign('refrigerant', extraction.slots.refrigerant, extraction.confidence.refrigerant);
  assign('pressurePsi', extraction.slots.pressurePsi, extraction.confidence.pressurePsi);
  assign('partReplaced', extraction.slots.partReplaced, extraction.confidence.partReplaced);
  assign('serviceChargeInr', extraction.slots.serviceChargeInr, extraction.confidence.serviceChargeInr);
  assign('paymentMode', extraction.slots.paymentMode, extraction.confidence.paymentMode);
  if (extraction.slots.warrantyFlag !== undefined) {
    nextCard.warrantyFlag = extraction.slots.warrantyFlag;
    nextConfidence.warrantyFlag = extraction.confidence.warrantyFlag ?? 0.9;
    changedSlots.push('warrantyFlag');
  }

  nextCard.lastPatchedSlots = changedSlots;
  nextCard.updatedAt = Date.now();

  return { nextJobCard: nextCard, changedSlots };
}

/**
 * Evaluate required slots on the full accumulated `stableJobCardState`.
 */
export function getMissingOrLowConfidenceSlots(card: StableJobCardState): {
  missingRequired: Array<'brand' | 'pressurePsi' | 'serviceChargeInr'>;
  lowConfidence: SlotName[];
} {
  const missingRequired = REQUIRED_SLOTS.filter(
    (req) => card[req] === null || card[req] === undefined
  );
  const lowConfidence = REQUIRED_SLOTS.filter(
    (req) => card[req] !== null && (card.confidence[req] ?? 0) < SLOT_CONFIDENCE_THRESHOLD
  );
  return { missingRequired, lowConfidence };
}

/**
 * Build short, interruptible CONFIRMATION readback strictly < 15 words (Shah).
 */
export function buildConfirmationUtterance(
  card: StableJobCardState,
  language: IndianLanguageCode = 'en-IN'
): string {
  const brandTon = [card.brand ?? 'AC', card.tonnage ? card.tonnage.replace(' Ton', 'T') : '']
    .filter(Boolean)
    .join(' ');
  const gasPart = [
    card.refrigerant ?? '',
    card.pressurePsi ? `${card.pressurePsi} PSI` : '',
  ]
    .filter(Boolean)
    .join(' ');
  const partStr = card.partReplaced
    ? card.partReplaced.replace('Outdoor ', '').replace('Inverter ', '')
    : '';
  const priceStr = card.serviceChargeInr ? `₹${card.serviceChargeInr.toLocaleString('en-IN')}` : '';
  const payStr = card.paymentMode ?? '';

  const summaryBits = [brandTon, gasPart, partStr, `${priceStr} ${payStr}`.trim()]
    .filter(Boolean)
    .join(', ');

  if (language !== 'en-IN') {
    const profile = getIndianLanguageProfile(language);
    return profile.tts.confirmReadback(summaryBits);
  }

  const candidate = `Logged ${summaryBits}. Say Change or Confirm.`;
  const words = candidate.trim().split(/\s+/);
  if (words.length < 15) {
    return candidate;
  }

  // Ultra-compact fallback guaranteed < 15 words
  const compact = `Logged ${brandTon}, ${card.pressurePsi ?? '?'} PSI, ${priceStr}. Say Change or Confirm.`;
  return compact;
}

/**
 * Format localized delta readback for CONFIGURATION patches (Shah).
 */
function buildPatchDeltaUtterance(
  card: StableJobCardState,
  patched: SlotName[],
  language: IndianLanguageCode = 'en-IN'
): string {
  const parts: string[] = [];
  if (patched.includes('pressurePsi') && card.pressurePsi !== null) {
    parts.push(`${card.pressurePsi} PSI`);
  }
  if (patched.includes('serviceChargeInr') && card.serviceChargeInr !== null) {
    parts.push(`₹${card.serviceChargeInr.toLocaleString('en-IN')}`);
  }
  if (patched.includes('paymentMode') && card.paymentMode !== null) {
    parts.push(card.paymentMode);
  }
  if (patched.includes('partReplaced') && card.partReplaced !== null) {
    parts.push(card.partReplaced);
  }
  if (patched.includes('brand') && card.brand !== null) {
    parts.push(card.brand);
  }
  if (patched.includes('refrigerant') && card.refrigerant !== null) {
    parts.push(card.refrigerant);
  }
  if (patched.includes('tonnage') && card.tonnage !== null) {
    parts.push(card.tonnage);
  }

  const deltaText = parts.length > 0 ? parts.join(', ') : 'job card';
  if (language !== 'en-IN') {
    return getIndianLanguageProfile(language).tts.patchDelta(deltaText);
  }
  return `Updated to ${deltaText}. Say Confirm to send.`;
}

function makePlan(text: string, isInterruptible = true): InstantaneousResponsePlan {
  return {
    utteranceId: `utt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    text,
    isInterruptible,
    status: 'SPEAKING',
    startedAt: Date.now(),
    interruptedAt: null,
  };
}

/**
 * 4-Phase FSM Transition Handler (Shah)
 */
export function processTurnInDialogueEngine(
  prevState: DialogueEngineState,
  extraction: SlotExtractionResult,
  utteranceConfidence = 0.92,
  language: IndianLanguageCode = 'en-IN',
  conversationContext?: ConversationTurnContext
): EngineStepOutcome {
  const { phase, stableJobCardState } = prevState;
  const langProfile = getIndianLanguageProfile(language);

  // -------------------------------------------------------------------------
  // PHASE 4: FINAL_COMMIT — Conservative Intervention Policy (Shah)
  // -------------------------------------------------------------------------
  if (phase === 'FINAL_COMMIT') {
    const isLowConf = utteranceConfidence < FINAL_COMMIT_CONFIDENCE_FLOOR;
    const isAmbiguous = extraction.detectedIntent === 'AMBIGUOUS' || extraction.detectedIntent === 'NONE';

    if (isLowConf || isAmbiguous) {
      const amountLabel = stableJobCardState.serviceChargeInr
        ? `₹${stableJobCardState.serviceChargeInr.toLocaleString('en-IN')}`
        : 'this';
      const plan = makePlan(langProfile.tts.disambiguate(amountLabel), true);
      return {
        state: {
          ...prevState,
          phase: 'FINAL_COMMIT',
          instantaneousResponsePlan: plan,
          readyToCommit: false,
          needsDisambiguation: true,
        },
        shouldCommitSideEffects: false,
        ttsUtterance: plan,
        turnKind: 'DISAMBIGUATION',
      };
    }

    if (extraction.detectedIntent === 'CANCEL') {
      const plan = makePlan(langProfile.tts.cancelled, true);
      return {
        state: {
          ...prevState,
          phase: 'CONFIRMATION',
          instantaneousResponsePlan: plan,
          readyToCommit: false,
          needsDisambiguation: false,
        },
        shouldCommitSideEffects: false,
        ttsUtterance: plan,
        turnKind: 'CONVERSATIONAL',
      };
    }

    if (extraction.detectedIntent === 'PATCH_EDIT') {
      const { nextJobCard, changedSlots } = mergeSlotsIntoJobCard(stableJobCardState, extraction);
      const plan = makePlan(buildPatchDeltaUtterance(nextJobCard, changedSlots, language), true);
      return {
        state: {
          ...prevState,
          phase: 'CONFIGURATION',
          stableJobCardState: nextJobCard,
          instantaneousResponsePlan: plan,
          readyToCommit: false,
          needsDisambiguation: false,
        },
        shouldCommitSideEffects: false,
        ttsUtterance: plan,
        turnKind: 'JOB_LOG',
      };
    }

    if (extraction.detectedIntent === 'CONFIRM' && utteranceConfidence >= FINAL_COMMIT_CONFIDENCE_FLOOR) {
      const plan = makePlan(langProfile.tts.committed, false);
      return {
        state: {
          ...prevState,
          phase: 'FINAL_COMMIT',
          instantaneousResponsePlan: plan,
          readyToCommit: true,
          needsDisambiguation: false,
        },
        shouldCommitSideEffects: true,
        ttsUtterance: plan,
        turnKind: 'CONFIRMATION',
      };
    }
  }

  // -------------------------------------------------------------------------
  // PHASE 2 & 3: CONFIGURATION / CONFIRMATION — Localized JSON Patching & Natural Chat
  // -------------------------------------------------------------------------
  if (
    (phase === 'CONFIRMATION' || phase === 'CONFIGURATION') &&
    extraction.detectedIntent === 'PATCH_EDIT'
  ) {
    const { nextJobCard, changedSlots } = mergeSlotsIntoJobCard(stableJobCardState, extraction);
    const plan = makePlan(buildPatchDeltaUtterance(nextJobCard, changedSlots, language), true);
    return {
      state: {
        ...prevState,
        phase: 'CONFIGURATION',
        stableJobCardState: nextJobCard,
        instantaneousResponsePlan: plan,
        readyToCommit: false,
        needsDisambiguation: false,
      },
      shouldCommitSideEffects: false,
      ttsUtterance: plan,
      turnKind: 'JOB_LOG',
    };
  }

  if (
    (phase === 'CONFIRMATION' || phase === 'CONFIGURATION') &&
    extraction.detectedIntent === 'CONFIRM'
  ) {
    // Check Conservative Intervention Policy before executing side effects
    if (utteranceConfidence < FINAL_COMMIT_CONFIDENCE_FLOOR) {
      const amountLabel = stableJobCardState.serviceChargeInr
        ? `₹${stableJobCardState.serviceChargeInr.toLocaleString('en-IN')}`
        : 'this';
      const plan = makePlan(langProfile.tts.disambiguate(amountLabel), true);
      return {
        state: {
          ...prevState,
          phase: 'FINAL_COMMIT',
          instantaneousResponsePlan: plan,
          readyToCommit: false,
          needsDisambiguation: true,
        },
        shouldCommitSideEffects: false,
        ttsUtterance: plan,
        turnKind: 'DISAMBIGUATION',
      };
    }

    const plan = makePlan(langProfile.tts.committed, false);
    return {
      state: {
        ...prevState,
        phase: 'FINAL_COMMIT',
        instantaneousResponsePlan: plan,
        readyToCommit: true,
        needsDisambiguation: false,
      },
      shouldCommitSideEffects: true,
      ttsUtterance: plan,
      turnKind: 'CONFIRMATION',
    };
  }

  if (
    (phase === 'CONFIRMATION' || phase === 'CONFIGURATION') &&
    extraction.detectedIntent === 'CANCEL'
  ) {
    const plan = makePlan(langProfile.tts.heldInEditing, true);
    return {
      state: {
        ...prevState,
        phase: 'CONFIGURATION',
        instantaneousResponsePlan: plan,
        readyToCommit: false,
        needsDisambiguation: false,
      },
      shouldCommitSideEffects: false,
      ttsUtterance: plan,
      turnKind: 'CONVERSATIONAL',
    };
  }

  if (
    (phase === 'CONFIRMATION' || phase === 'CONFIGURATION') &&
    (extraction.detectedIntent === 'NONE' || extraction.detectedIntent === 'AMBIGUOUS')
  ) {
    const reply =
      conversationContext?.assistantReplyOverride ??
      buildNaturalConversationalReply({
        utteranceText: conversationContext?.utteranceText ?? '',
        language,
        phase,
        card: stableJobCardState,
        history: conversationContext?.history,
      });
    const plan = makePlan(reply, true);
    return {
      state: {
        ...prevState,
        phase,
        instantaneousResponsePlan: plan,
        readyToCommit: false,
        needsDisambiguation: false,
      },
      shouldCommitSideEffects: false,
      ttsUtterance: plan,
      turnKind: 'CONVERSATIONAL',
    };
  }

  // -------------------------------------------------------------------------
  // PHASE 1: CAPTURE (Conversational follow-through OR incremental slot capture)
  // -------------------------------------------------------------------------
  if (
    extraction.detectedIntent === 'NONE' ||
    extraction.detectedIntent === 'AMBIGUOUS'
  ) {
    const reply =
      conversationContext?.assistantReplyOverride ??
      buildNaturalConversationalReply({
        utteranceText: conversationContext?.utteranceText ?? '',
        language,
        phase: 'CAPTURE',
        card: stableJobCardState,
        history: conversationContext?.history,
      });
    const plan = makePlan(reply, true);
    return {
      state: {
        ...prevState,
        phase: 'CAPTURE',
        stableJobCardState,
        instantaneousResponsePlan: plan,
        readyToCommit: false,
        needsDisambiguation: false,
      },
      shouldCommitSideEffects: false,
      ttsUtterance: plan,
      turnKind: 'CONVERSATIONAL',
    };
  }

  const { nextJobCard, changedSlots } = mergeSlotsIntoJobCard(stableJobCardState, extraction);
  const { missingRequired, lowConfidence } = getMissingOrLowConfidenceSlots(nextJobCard);

  if (
    changedSlots.length === 0 &&
    missingRequired.length > 0 &&
    (extraction.detectedIntent === 'CONFIRM' || extraction.detectedIntent === 'CANCEL')
  ) {
    const reply =
      conversationContext?.assistantReplyOverride ??
      buildNaturalConversationalReply({
        utteranceText: conversationContext?.utteranceText ?? '',
        language,
        phase: 'CAPTURE',
        card: nextJobCard,
        history: conversationContext?.history,
      });
    const plan = makePlan(reply, true);
    return {
      state: {
        ...prevState,
        phase: 'CAPTURE',
        stableJobCardState: nextJobCard,
        instantaneousResponsePlan: plan,
        readyToCommit: false,
        needsDisambiguation: false,
      },
      shouldCommitSideEffects: false,
      ttsUtterance: plan,
      turnKind: 'CONVERSATIONAL',
    };
  }

  if (missingRequired.length > 0 || lowConfidence.length > 0) {
    const prompt = buildNaturalMissingSlotReply({
      card: nextJobCard,
      missingRequired,
      lowConfidence,
      language,
      asrConfidence: utteranceConfidence,
    });
    const plan = makePlan(prompt, true);
    return {
      state: {
        ...prevState,
        phase: 'CAPTURE',
        stableJobCardState: nextJobCard,
        instantaneousResponsePlan: plan,
        readyToCommit: false,
        needsDisambiguation: false,
      },
      shouldCommitSideEffects: false,
      ttsUtterance: plan,
      turnKind: 'JOB_LOG',
    };
  }

  // All required slots present with sufficient confidence -> enter CONFIRMATION
  const confirmText = buildConfirmationUtterance(nextJobCard, language);
  const plan = makePlan(confirmText, true);
  return {
    state: {
      ...prevState,
      phase: 'CONFIRMATION',
      stableJobCardState: nextJobCard,
      instantaneousResponsePlan: plan,
      readyToCommit: false,
      needsDisambiguation: false,
    },
    shouldCommitSideEffects: false,
    ttsUtterance: plan,
    turnKind: 'CONFIRMATION',
  };
}
