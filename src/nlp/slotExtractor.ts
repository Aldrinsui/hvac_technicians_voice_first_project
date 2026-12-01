import type {
  DialogueIntent,
  DialoguePhase,
  PaymentMode,
  SlotExtractionResult,
  SlotName,
  StableJobCardState,
} from '../types/dialogue';
import { normalizeIndianRegionalText } from '../data/indianLanguages';

/**
 * Module 6: Task-Oriented Slot-Filling & Targeted Slice Recovery
 *
 * Research References:
 * 1. Qin et al. (arXiv:2311.09008, 2023),
 *    "End-to-end Task-oriented Dialogue: A Survey of Tasks, Methods, and Future Directions".
 * 2. Yang, Stolcke, & Heck (arXiv:2512.02593, Dec 2025),
 *    "Spoken Conversational Agents with Large Language Models".
 *
 * Mechanism Implemented:
 * - Extracts typed HVAC job-card JSON slots with per-slot confidence scores.
 * - Detects Dialogue Intent (`LOG_SLOTS`, `PATCH_EDIT`, `CONFIRM`, `CANCEL`, `AMBIGUOUS`).
 * - Required-slot & confidence gate: if `brand`, `pressurePsi`, or `serviceChargeInr`
 *   is missing or has confidence < 0.75, generates a minimal targeted slice prompt
 *   asking ONLY for the missing fields instead of re-prompting the whole job card.
 * - Computes exact Slot-Filling Precision / Recall / F1 against ground-truth presets.
 */

export const REQUIRED_SLOTS: Array<'brand' | 'pressurePsi' | 'serviceChargeInr'> = [
  'brand',
  'pressurePsi',
  'serviceChargeInr',
];

export const SLOT_CONFIDENCE_THRESHOLD = 0.75;

const BRAND_PATTERNS: Array<{ pattern: RegExp; brand: string }> = [
  { pattern: /\blg\b/i, brand: 'LG' },
  { pattern: /\bvoltas\b/i, brand: 'Voltas' },
  { pattern: /\bdaikin\b/i, brand: 'Daikin' },
  { pattern: /\bsamsung\b/i, brand: 'Samsung' },
  { pattern: /\bblue\s*star\b/i, brand: 'Blue Star' },
  { pattern: /\bhitachi\b/i, brand: 'Hitachi' },
  { pattern: /\bcarrier\b/i, brand: 'Carrier' },
  { pattern: /\bo\s*general\b/i, brand: 'O General' },
  { pattern: /\blloyd\b/i, brand: 'Lloyd' },
  { pattern: /\bwhirlpool\b/i, brand: 'Whirlpool' },
  { pattern: /\bpanasonic\b/i, brand: 'Panasonic' },
];

const PART_PATTERNS: Array<{ pattern: RegExp; part: string; warrantyDefault: boolean }> = [
  { pattern: /\b(?:outdoor\s+)?capacitor\b/i, part: 'Outdoor Capacitor', warrantyDefault: true },
  { pattern: /\bpcb\s*relay\b/i, part: 'PCB Relay', warrantyDefault: true },
  { pattern: /\bpcb\b/i, part: 'Inverter PCB', warrantyDefault: true },
  { pattern: /\bcompressor\b/i, part: 'Compressor', warrantyDefault: true },
  { pattern: /\bfan\s*motor\b/i, part: 'Outdoor Fan Motor', warrantyDefault: true },
  { pattern: /\bthermostat\b/i, part: 'Thermostat Sensor', warrantyDefault: false },
  { pattern: /\bvalve\b/i, part: 'Service Valve', warrantyDefault: false },
];

export function extractSlotsDeterministic(
  text: string,
  asrConfidence = 0.92,
  currentPhase: DialoguePhase = 'CAPTURE'
): SlotExtractionResult {
  const cleaned = normalizeIndianRegionalText(text);
  const lower = cleaned.toLowerCase();

  const slots: SlotExtractionResult['slots'] = {};
  const confidence: SlotExtractionResult['confidence'] = {};

  // 1. Brand
  for (const b of BRAND_PATTERNS) {
    if (b.pattern.test(cleaned)) {
      slots.brand = b.brand;
      confidence.brand = clampConfidence(asrConfidence + 0.05);
      break;
    }
  }

  // 2. Tonnage
  const tonMatch = cleaned.match(/\b(\d+(?:\.\d+)?)\s*ton(?:s|nage)?\b/i);
  if (tonMatch) {
    slots.tonnage = `${tonMatch[1]} Ton`;
    confidence.tonnage = clampConfidence(asrConfidence);
  }

  // 3. AC Type
  if (/\binverter\s+split\b/i.test(cleaned)) {
    slots.acType = 'Inverter Split AC';
    confidence.acType = clampConfidence(asrConfidence);
  } else if (/\binverter\b/i.test(cleaned)) {
    slots.acType = 'Inverter Split AC';
    confidence.acType = clampConfidence(asrConfidence - 0.02);
  } else if (/\bsplit\s*(?:ac)?\b/i.test(cleaned)) {
    slots.acType = 'Split AC';
    confidence.acType = clampConfidence(asrConfidence);
  } else if (/\bwindow\s*(?:ac)?\b/i.test(cleaned)) {
    slots.acType = 'Window AC';
    confidence.acType = clampConfidence(asrConfidence);
  }

  // 4. Refrigerant
  const refMatch = cleaned.match(/\b(R32|R410A|R22|R134A)\b/i);
  if (refMatch) {
    slots.refrigerant = refMatch[1].toUpperCase();
    confidence.refrigerant = clampConfidence(asrConfidence + 0.04);
  }

  // 5. Pressure PSI
  const psiMatch =
    cleaned.match(/\b(\d{2,3})\s*psi\b/i) ??
    cleaned.match(/\b(?:gas|pressure)\s+(?:to|at|is)?\s*(\d{2,3})\b/i);
  if (psiMatch) {
    const psiVal = Number.parseInt(psiMatch[1], 10);
    if (psiVal >= 20 && psiVal <= 500) {
      slots.pressurePsi = psiVal;
      confidence.pressurePsi = clampConfidence(asrConfidence + 0.03);
    }
  }

  // 6. Part Replaced & Warranty Flag
  for (const p of PART_PATTERNS) {
    if (p.pattern.test(cleaned)) {
      slots.partReplaced = p.part;
      confidence.partReplaced = clampConfidence(asrConfidence);
      if (p.warrantyDefault || /\bwarranty|claim\b/i.test(cleaned)) {
        slots.warrantyFlag = true;
        confidence.warrantyFlag = clampConfidence(asrConfidence);
      }
      break;
    }
  }
  if (/\bno\s+warranty\b/i.test(cleaned)) {
    slots.warrantyFlag = false;
    confidence.warrantyFlag = 0.9;
  } else if (/\bwarranty|claim\b/i.test(cleaned) && slots.warrantyFlag === undefined) {
    slots.warrantyFlag = true;
    confidence.warrantyFlag = clampConfidence(asrConfidence);
  }

  // 7. Payment Mode
  if (/\b(?:upi|gpay|g-pay|google\s*pay|phonepe|paytm)\b/i.test(cleaned)) {
    slots.paymentMode = 'UPI';
    confidence.paymentMode = clampConfidence(asrConfidence + 0.04);
  } else if (/\bcash\b/i.test(cleaned)) {
    slots.paymentMode = 'Cash';
    confidence.paymentMode = clampConfidence(asrConfidence + 0.03);
  } else if (/\bcard\b/i.test(cleaned)) {
    slots.paymentMode = 'Card';
    confidence.paymentMode = clampConfidence(asrConfidence + 0.02);
  }

  // 8. Service Charge (INR) - strip PSI/tonnage/refrigerant numbers before matching INR
  const scrubbedForMoney = cleaned
    .replace(/\b\d{2,3}\s*psi\b/gi, '')
    .replace(/\b\d+(?:\.\d+)?\s*ton(?:s)?\b/gi, '')
    .replace(/\bR(?:32|410A|22|134A)\b/gi, '');

  const moneyPatterns = [
    /(?:₹|rs\.?|inr)\s*(\d{3,5})\b/i,
    /\b(\d{3,5})\s*(?:rupees|inr|rs|upi|gpay|cash|card|pannanga|paid|charge|amount|rate)\b/i,
    /\b(?:customer|charge|amount|rate|bill|paid)\s+(?:is\s+|to\s+|for\s+)?(\d{3,5})\b/i,
    /\b(?:to|for)\s+(\d{3,5})\b/i,
  ];

  for (const mp of moneyPatterns) {
    const m = scrubbedForMoney.match(mp);
    if (m) {
      const amount = Number.parseInt(m[1], 10);
      if (amount >= 100 && amount <= 50000) {
        slots.serviceChargeInr = amount;
        confidence.serviceChargeInr = clampConfidence(asrConfidence + 0.02);
        break;
      }
    }
  }

  // 9. Determine Dialogue Intent
  const detectedIntent = classifyDialogueIntent(lower, slots, asrConfidence, currentPhase);

  // 10. Identify missing/low-confidence required slots for single-turn extraction view
  const missingRequiredSlots = REQUIRED_SLOTS.filter((req) => slots[req] === undefined);
  const lowConfidenceSlots = (Object.keys(confidence) as SlotName[]).filter(
    (k) => (confidence[k] ?? 0) < SLOT_CONFIDENCE_THRESHOLD
  );

  const targetedFollowUpPrompt = buildTargetedSlicePrompt(missingRequiredSlots, lowConfidenceSlots);

  return {
    slots,
    confidence,
    missingRequiredSlots,
    lowConfidenceSlots,
    targetedFollowUpPrompt,
    detectedIntent,
    extractionSource: 'LOCAL_DETERMINISTIC',
  };
}

function classifyDialogueIntent(
  lower: string,
  slots: SlotExtractionResult['slots'],
  asrConfidence: number,
  currentPhase: DialoguePhase
): DialogueIntent {
  const hasCancel = /\b(?:cancel|abort|stop|discard|venam|venaam|nahi|mat\s+bhejo)\b/i.test(lower);
  const inReadyPhase = currentPhase === 'CONFIRMATION' || currentPhase === 'FINAL_COMMIT';
  const hasCasualOkay =
    inReadyPhase && /^(?:சரி|ठीक है|సరే|ಸರಿ|ശരി|ok|okay|sure|fine|go\s+ahead)$/i.test(lower.trim());
  const hasConfirm =
    hasCasualOkay || /\b(?:confirm|confirmed|send|submit|approve|proceed|bhejo|anuppu)\b/i.test(lower);
  const hasExplicitConflict = hasCancel && hasConfirm;
  const hasCommitAmbiguity =
    currentPhase === 'FINAL_COMMIT' &&
    (/\b(?:maybe|not\s+sure|wait\s+a|or\s+cancel|kya\s+bolu|hello|noise|background|chatter|huh|what)\b/i.test(
      lower
    ) ||
      asrConfidence < 0.85);

  if (hasExplicitConflict || hasCommitAmbiguity) {
    return 'AMBIGUOUS';
  }

  const hasEditVerb = /\b(?:change|edit|update|patch|modify|fix|set|correct|actually|maathu|badlo)\b/i.test(lower);
  const slotCount = Object.keys(slots).length;
  const hasNumericReadingOrBill =
    slots.pressurePsi !== undefined || slots.serviceChargeInr !== undefined;
  const isDiagnosticQuestion =
    /\?$/.test(lower.trim()) ||
    /\b(?:what\s+(?:should|is)|why\s+(?:is|are)|how\s+(?:much|many|to)|normal|ideal|standard|should\s+be|enna|kya|kitna|kyun|kaise|என்ன|எவ்ளோ|எவ்வளவு|ஏன்|क्यों|कितना|क्या)\b/i.test(
      lower
    );

  if (
    isDiagnosticQuestion &&
    !hasNumericReadingOrBill &&
    !hasEditVerb &&
    !hasConfirm &&
    !hasCancel &&
    currentPhase !== 'FINAL_COMMIT'
  ) {
    return 'NONE';
  }

  if (hasEditVerb && slotCount > 0) {
    return 'PATCH_EDIT';
  }
  if ((currentPhase === 'CONFIGURATION' || currentPhase === 'CONFIRMATION') && slotCount > 0 && !hasConfirm && !hasCancel) {
    return 'PATCH_EDIT';
  }

  if (hasCancel && slotCount === 0) return 'CANCEL';
  if (hasConfirm && slotCount === 0) return 'CONFIRM';
  if (slotCount > 0) return 'LOG_SLOTS';
  if (hasConfirm) return 'CONFIRM';
  if (hasCancel) return 'CANCEL';

  return currentPhase === 'FINAL_COMMIT' ? 'AMBIGUOUS' : 'NONE';
}

/**
 * Targeted Slice Prompt Builder (Qin et al., 2023; Yang et al., 2025):
 * Never asks the technician to repeat the whole job card. Prompts ONLY for the
 * missing or low-confidence slice conversationally.
 */
export function buildTargetedSlicePrompt(
  missingRequired: Array<'brand' | 'pressurePsi' | 'serviceChargeInr'>,
  lowConfidence: SlotName[]
): string | null {
  const needBrand = missingRequired.includes('brand') || lowConfidence.includes('brand');
  const needPsi = missingRequired.includes('pressurePsi') || lowConfidence.includes('pressurePsi');
  const needAmount =
    missingRequired.includes('serviceChargeInr') || lowConfidence.includes('serviceChargeInr');

  const slices: string[] = [];
  if (needBrand) slices.push('AC brand');
  if (needPsi) slices.push('gas PSI');
  if (needAmount) slices.push('service amount');

  if (slices.length === 0) return null;

  if (slices.length === 1) {
    return `Got it — what was the final ${slices[0]}?`;
  }
  if (slices.length === 2) {
    return `Got that — just need the ${slices[0]} and ${slices[1]} when you're ready.`;
  }
  return `Whenever you're ready, share the ${slices.join(', ')}.`;
}

/**
 * Evaluate Slot-Filling F1 against ground truth (Qin et al., 2023).
 */
export function computeSlotFillingF1(
  predicted: StableJobCardState,
  groundTruth: Partial<Record<SlotName, string | number | boolean>>
): { precision: number; recall: number; f1: number; matched: number; predictedCount: number; truthCount: number } {
  const evalKeys: SlotName[] = [
    'brand',
    'tonnage',
    'acType',
    'refrigerant',
    'pressurePsi',
    'partReplaced',
    'serviceChargeInr',
    'paymentMode',
    'warrantyFlag',
  ];

  let tp = 0;
  let fp = 0;
  let fn = 0;

  for (const key of evalKeys) {
    const truthVal = groundTruth[key];
    const predVal = predicted[key];

    const hasTruth = truthVal !== undefined && truthVal !== null;
    const hasPred =
      key === 'warrantyFlag'
        ? predVal === true || truthVal !== undefined
        : predVal !== undefined && predVal !== null;

    if (hasTruth && hasPred) {
      if (String(predVal).toLowerCase() === String(truthVal).toLowerCase()) {
        tp += 1;
      } else {
        fp += 1;
        fn += 1;
      }
    } else if (hasPred && !hasTruth && key !== 'warrantyFlag') {
      fp += 1;
    } else if (hasTruth && !hasPred) {
      fn += 1;
    }
  }

  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

  return {
    precision: round3(precision),
    recall: round3(recall),
    f1: round3(f1),
    matched: tp,
    predictedCount: tp + fp,
    truthCount: tp + fn,
  };
}

export async function extractSlotsWithFallback(
  text: string,
  asrConfidence = 0.92,
  currentPhase: DialoguePhase = 'CAPTURE',
  options?: { apiKey?: string; forceLocal?: boolean }
): Promise<SlotExtractionResult> {
  const deterministic = extractSlotsDeterministic(text, asrConfidence, currentPhase);

  const apiKey =
    options?.apiKey ??
    (typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_GEMINI_API_KEY as string | undefined)
      : undefined);

  if (!apiKey || apiKey.trim().length === 0 || options?.forceLocal) {
    return deterministic;
  }

  try {
    const prompt = [
      'Extract Indian HVAC service job card JSON from this utterance.',
      `Phase: ${currentPhase}`,
      `Utterance: "${text}"`,
      'Return strictly JSON with keys: brand, tonnage, acType, refrigerant, pressurePsi (number), partReplaced, serviceChargeInr (number), paymentMode ("UPI"|"Cash"|"Card"), warrantyFlag (boolean), detectedIntent ("LOG_SLOTS"|"PATCH_EDIT"|"CONFIRM"|"CANCEL"|"AMBIGUOUS").',
    ].join('\n');

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey.trim())}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.0,
            responseMimeType: 'application/json',
          },
        }),
      }
    );

    if (response.ok) {
      const data = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawJson = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (rawJson) {
        const parsed = JSON.parse(rawJson) as Record<string, unknown>;
        const mergedSlots = { ...deterministic.slots };
        const mergedConf = { ...deterministic.confidence };

        if (typeof parsed.brand === 'string' && parsed.brand) {
          mergedSlots.brand = parsed.brand;
          mergedConf.brand = clampConfidence(asrConfidence + 0.04);
        }
        if (typeof parsed.pressurePsi === 'number') {
          mergedSlots.pressurePsi = parsed.pressurePsi;
          mergedConf.pressurePsi = clampConfidence(asrConfidence + 0.04);
        }
        if (typeof parsed.serviceChargeInr === 'number') {
          mergedSlots.serviceChargeInr = parsed.serviceChargeInr;
          mergedConf.serviceChargeInr = clampConfidence(asrConfidence + 0.04);
        }
        if (typeof parsed.tonnage === 'string' && parsed.tonnage) {
          mergedSlots.tonnage = parsed.tonnage;
          mergedConf.tonnage = clampConfidence(asrConfidence);
        }
        if (typeof parsed.refrigerant === 'string' && parsed.refrigerant) {
          mergedSlots.refrigerant = parsed.refrigerant;
          mergedConf.refrigerant = clampConfidence(asrConfidence);
        }
        if (typeof parsed.partReplaced === 'string' && parsed.partReplaced) {
          mergedSlots.partReplaced = parsed.partReplaced;
          mergedConf.partReplaced = clampConfidence(asrConfidence);
        }
        if (
          parsed.paymentMode === 'UPI' ||
          parsed.paymentMode === 'Cash' ||
          parsed.paymentMode === 'Card'
        ) {
          mergedSlots.paymentMode = parsed.paymentMode as PaymentMode;
          mergedConf.paymentMode = clampConfidence(asrConfidence);
        }

        const missingRequiredSlots = REQUIRED_SLOTS.filter((req) => mergedSlots[req] === undefined);
        const lowConfidenceSlots = (Object.keys(mergedConf) as SlotName[]).filter(
          (k) => (mergedConf[k] ?? 0) < SLOT_CONFIDENCE_THRESHOLD
        );

        return {
          slots: mergedSlots,
          confidence: mergedConf,
          missingRequiredSlots,
          lowConfidenceSlots,
          targetedFollowUpPrompt: buildTargetedSlicePrompt(missingRequiredSlots, lowConfidenceSlots),
          detectedIntent: deterministic.detectedIntent,
          extractionSource: 'GEMINI',
        };
      }
    }
  } catch {
    // Fall back silently to deterministic extraction
  }

  return deterministic;
}

function clampConfidence(val: number): number {
  return Math.round(Math.max(0.1, Math.min(0.99, val)) * 100) / 100;
}

function round3(val: number): number {
  return Math.round(val * 1000) / 1000;
}
