import type { AsrCorrectionResult, CustomLexiconEntry, NBestHypothesis } from '../types/dialogue';
import { normalizeIndianDigits, normalizeIndianRegionalText } from '../data/indianLanguages';

/**
 * Module 4: N-Best Generative ASR Error Correction (Indian Accents & Code-Mixing)
 *
 * Research References:
 * 1. Ma, Qian, Manakul, Gales, & Knill (arXiv:2307.04172, 2023),
 *    "Can Generative Large Language Models Perform ASR Error Correction?"
 * 2. Shankar et al. (2024),
 *    "Incontext Mixing (ICM): Codemixed Prompts for Multilingual LLMs".
 *
 * Mechanism Implemented:
 * - Consumes top N = 5 ranked ASR hypotheses (`maxAlternatives = 5`) sorted by confidence.
 * - Constructs Ma et al.'s strict XML hypothesis prompt (<hypothesis1>.. <hypothesis5>)
 *   combined with few-shot In-Context Mixing (ICM) Tanglish & Hinglish HVAC examples.
 * - Enforces length-preserving & numeric-preservation constraints to prevent LLM
 *   hallucination or accidental deletion of pressure/price digits (a documented failure
 *   mode in Ma et al., 2023).
 * - Provides a 100% deterministic phonetic + code-mixed dictionary scorer across all
 *   N-best hypotheses when VITE_GEMINI_API_KEY is absent or offline.
 */

interface PhoneticRule {
  pattern: RegExp;
  replacement: string;
  label: string;
}

const PHONETIC_ICM_DICTIONARY: PhoneticRule[] = [
  // Tonnage (Tanglish & Hinglish)
  { pattern: /\bonn?ara(?:i)?\s+ton\b/gi, replacement: '1.5 Ton', label: 'onnara ton -> 1.5 Ton' },
  { pattern: /\bdedh?\s+ton\b/gi, replacement: '1.5 Ton', label: 'dedh ton -> 1.5 Ton' },
  { pattern: /\bdate\s+ton\b/gi, replacement: '1.5 Ton', label: 'date ton -> 1.5 Ton' },
  { pattern: /\bone\s+and\s+(?:a\s+)?half\s+ton\b/gi, replacement: '1.5 Ton', label: 'one and half ton -> 1.5 Ton' },
  { pattern: /\b(?:rendu|do)\s+ton\b/gi, replacement: '2.0 Ton', label: 'rendu/do ton -> 2.0 Ton' },
  { pattern: /\b(?:oru|ek)\s+ton\b/gi, replacement: '1.0 Ton', label: 'oru/ek ton -> 1.0 Ton' },

  // Refrigerants
  { pattern: /\b(?:r|are)\s*[-\s]?thirty\s+two\b/gi, replacement: 'R32', label: 'R thirty two -> R32' },
  { pattern: /\b(?:r|are)[-\s]+32\b/gi, replacement: 'R32', label: 'R 32 -> R32' },
  { pattern: /\b(?:r|are)\s*[-\s]?four\s+ten\s*a\b/gi, replacement: 'R410A', label: 'R four ten A -> R410A' },
  { pattern: /\b(?:r|are)[-\s]+410\s*a\b/gi, replacement: 'R410A', label: 'R 410A -> R410A' },
  { pattern: /\b(?:r|are)\s*[-\s]?twenty\s+two\b/gi, replacement: 'R22', label: 'R twenty two -> R22' },
  { pattern: /\b(?:r|are)[-\s]+22\b/gi, replacement: 'R22', label: 'R 22 -> R22' },

  // Spare parts & HVAC components
  { pattern: /\bkapasit[aeo]r\b/gi, replacement: 'Capacitor', label: 'kapasitar -> Capacitor' },
  { pattern: /\bcapasit[aeo]r\b/gi, replacement: 'Capacitor', label: 'capasitar -> Capacitor' },
  { pattern: /\bcapaciter\b/gi, replacement: 'Capacitor', label: 'capaciter -> Capacitor' },
  { pattern: /\bp\.?\s*c\.?\s*b\.?\s*re?lay\b/gi, replacement: 'PCB Relay', label: 'PCB relay -> PCB Relay' },
  { pattern: /\bpeeceebee\s*relay\b/gi, replacement: 'PCB Relay', label: 'peeceebee relay -> PCB Relay' },
  { pattern: /\bcompresor\b/gi, replacement: 'Compressor', label: 'compresor -> Compressor' },
  { pattern: /\bthermostate?\b/gi, replacement: 'Thermostat', label: 'thermostate -> Thermostat' },

  // Payment & UPI normalization
  { pattern: /\b(?:g[-\s]?pay|google\s*pay|jee\s*pay)\b/gi, replacement: 'UPI', label: 'G-Pay/Google Pay -> UPI' },
  { pattern: /\b(?:phone\s*pe|pay\s*tm)\b/gi, replacement: 'UPI', label: 'PhonePe/Paytm -> UPI' },

  // Spoken Tamil & Hindi currency numerals
  { pattern: /\ba+yiram\s+ettu\s+nooru\b/gi, replacement: '1800', label: 'aayiram ettu nooru -> 1800' },
  { pattern: /\ba+yiram\s+anju\s+nooru\b/gi, replacement: '1500', label: 'aayiram anju nooru -> 1500' },
  { pattern: /\bathar[ae]h?\s+sau\b/gi, replacement: '1800', label: 'atharah sau -> 1800' },
  { pattern: /\bpandrah?\s+sau\b/gi, replacement: '1500', label: 'pandrah sau -> 1500' },
  { pattern: /\b(?:rendayiram|do\s+hazaar)\b/gi, replacement: '2000', label: 'rendayiram/do hazaar -> 2000' },

  // Units & Confirmation cues
  { pattern: /\bp\.?\s*s\.?\s*i\.?\b/gi, replacement: 'PSI', label: 'p s i -> PSI' },
  { pattern: /\b(?:aama+|haan+|aamaam)\b/gi, replacement: 'Confirm', label: 'aama/haan -> Confirm' },
  { pattern: /\b(?:maathinen|badla|badal\s+diya)\b/gi, replacement: 'replaced', label: 'maathinen/badla -> replaced' },

  // Brand accent repairs
  { pattern: /\b(?:ell\s*jee|el\s*jee)\b/gi, replacement: 'LG', label: 'el jee -> LG' },
  { pattern: /\bvol\s*tass?\b/gi, replacement: 'Voltas', label: 'voltass -> Voltas' },
  { pattern: /\bdie\s*kin\b/gi, replacement: 'Daikin', label: 'die kin -> Daikin' },
  { pattern: /\bo\s+general\b/gi, replacement: 'O General', label: 'o general -> O General' },
];

const HVAC_DOMAIN_LEXICON = [
  'lg', 'voltas', 'daikin', 'samsung', 'bluestar', 'blue star', 'hitachi', 'carrier', 'o general',
  '1.5 ton', '1.0 ton', '2.0 ton', 'ton', 'split', 'inverter', 'window',
  'r32', 'r410a', 'r22', 'psi', 'gas',
  'capacitor', 'pcb relay', 'relay', 'compressor', 'fan motor', 'warranty',
  'upi', 'cash', 'card', 'confirm', 'cancel', 'change', 'replaced',
];

/**
 * Build Ma et al. (2023) XML N-Best prompt paired with Shankar et al. (2024) ICM examples.
 */
function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildNBestIcmPrompt(
  hypotheses: NBestHypothesis[],
  customLexicon: CustomLexiconEntry[] = []
): string {
  const sorted = sortHypotheses(hypotheses).slice(0, 5);
  const xmlLines: string[] = [];
  for (let i = 0; i < 5; i += 1) {
    const text = sorted[i]?.transcript ?? '';
    xmlLines.push(`<hypothesis${i + 1}>${text}</hypothesis${i + 1}>`);
  }

  const customHints =
    customLexicon.length > 0
      ? [
          '',
          'Technician-Adaptive Shorthand Lexicon:',
          ...customLexicon.slice(0, 12).map((e) => `- "${e.from}" -> "${e.to}" (${e.category})`),
        ]
      : [];

  return [
    'You are an Indian HVAC service voice-log ASR error corrector.',
    'Combine the N-best ASR hypotheses below into one clean, faithful transcript.',
    'STRICT CONSTRAINTS (Ma et al., 2023):',
    '1. Preserve ALL numbers (PSI, tonnage, INR amounts) verbatim or normalize spoken numerals cleanly.',
    '2. Do NOT delete slots or hallucinate new parts/charges not implied by the hypotheses.',
    '3. Keep roughly the same word length as the hypotheses.',
    '4. Output ONLY the corrected transcript string—no commentary.',
    '',
    'In-Context Mixing (ICM) Examples (Shankar et al., 2024):',
    'Example 1 (Tanglish):',
    '<hypothesis1>el jee onnara ton split AC R thirty two 115 PSI outdoor kapasitar maathinen 1800 G-Pay</hypothesis1>',
    'Corrected: LG 1.5 Ton split AC R32 115 PSI outdoor Capacitor replaced 1800 UPI',
    '',
    'Example 2 (Hinglish):',
    '<hypothesis1>voltass dedh ton inverter R four ten A 125 PSI PCB relay change kiya haan</hypothesis1>',
    'Corrected: Voltas 1.5 Ton inverter R410A 125 PSI PCB Relay change kiya Confirm',
    ...customHints,
    '',
    'Input Hypotheses:',
    ...xmlLines,
    'Corrected:',
  ].join('\n');
}

export function sortHypotheses(hypotheses: NBestHypothesis[]): NBestHypothesis[] {
  return [...hypotheses]
    .filter((h) => h.transcript.trim().length > 0)
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 5);
}

/**
 * Apply technician-adaptive custom lexicon + deterministic phonetic/ICM dictionary normalization.
 */
export function applyPhoneticDictionary(
  text: string,
  customLexicon: CustomLexiconEntry[] = []
): {
  normalized: string;
  replacements: Array<{ from: string; to: string }>;
} {
  let current = normalizeIndianRegionalText(text);
  const replacements: Array<{ from: string; to: string }> = [];

  if (customLexicon.length > 0) {
    const sortedCustom = [...customLexicon]
      .filter((e) => e.from.trim().length > 0 && e.to.trim().length > 0)
      .sort((a, b) => b.from.trim().length - a.from.trim().length);

    for (const entry of sortedCustom) {
      const fromTrim = entry.from.trim();
      const escaped = escapeRegExp(fromTrim);
      const isAsciiWord = /^[a-z0-9\s._-]+$/i.test(fromTrim);
      const pattern = isAsciiWord
        ? new RegExp(`\\b${escaped}\\b`, 'gi')
        : new RegExp(`(?:^|\\s)${escaped}(?=$|\\s|[.,!?])`, 'g');

      const match = current.match(pattern);
      if (match) {
        replacements.push({ from: fromTrim, to: entry.to.trim() });
        current = current.replace(pattern, (seg) =>
          seg.startsWith(' ') ? ` ${entry.to.trim()}` : entry.to.trim()
        );
      }
    }
  }

  for (const rule of PHONETIC_ICM_DICTIONARY) {
    const match = current.match(rule.pattern);
    if (match) {
      replacements.push({ from: match[0], to: rule.replacement });
      current = current.replace(rule.pattern, rule.replacement);
    }
  }

  // Collapse multi-spaces
  current = current.replace(/\s+/g, ' ').trim();
  return { normalized: current, replacements };
}

/**
 * Score a normalized hypothesis by HVAC domain vocabulary density + ASR confidence.
 */
export function scoreHvacDomainMatch(normalizedText: string, confidence: number): number {
  const lower = normalizedText.toLowerCase();
  let domainHits = 0;
  for (const term of HVAC_DOMAIN_LEXICON) {
    if (lower.includes(term)) {
      domainHits += 1;
    }
  }
  // Numeric slot hits (PSI, Ton, INR)
  const numericHits = (normalizedText.match(/\b\d+(?:\.\d+)?\b/g) ?? []).length;
  return domainHits * 1.5 + numericHits * 1.2 + confidence * 2.0;
}

/**
 * Ma et al. (2023) Length & Numeric Preservation Guard:
 * Rejects generative outputs that drop numeric digits or explode/collapse in length.
 */
export function isLengthAndNumberPreserved(source: string, candidate: string): boolean {
  const srcTokens = source.trim().split(/\s+/).filter(Boolean);
  const candTokens = candidate.trim().split(/\s+/).filter(Boolean);
  if (srcTokens.length === 0 || candTokens.length === 0) return false;

  const lengthRatio = candTokens.length / srcTokens.length;
  if (lengthRatio < 0.6 || lengthRatio > 1.6) {
    return false;
  }

  // Every multi-digit number in source must still exist in candidate (unless normalized from words)
  const normSource = normalizeIndianDigits(source);
  const normCandidate = normalizeIndianDigits(candidate);
  const srcNumbers = normSource.match(/\b\d+(?:\.\d+)?\b/g) ?? [];
  for (const num of srcNumbers) {
    if (!normCandidate.includes(num)) {
      return false;
    }
  }

  return true;
}

/**
 * Run Module 4 Post-ASR N-Best Correction.
 * Uses Gemini API if VITE_GEMINI_API_KEY is configured and reachable, otherwise
 * executes the deterministic N-best dictionary + domain scorer seamlessly.
 */
export async function correctAsrNBest(
  hypotheses: NBestHypothesis[],
  options?: { apiKey?: string; forceLocal?: boolean; customLexicon?: CustomLexiconEntry[] }
): Promise<AsrCorrectionResult> {
  const customLexicon = options?.customLexicon ?? [];
  const sorted = sortHypotheses(hypotheses);
  if (sorted.length === 0) {
    return {
      rawTop1: '',
      correctedText: '',
      selectedRank: 1,
      correctionSource: 'LOCAL_DICTIONARY_ICM',
      appliedReplacements: [],
      lengthPreserved: true,
      xmlPromptPreview: buildNBestIcmPrompt([], customLexicon),
    };
  }

  const rawTop1 = sorted[0].transcript;
  const xmlPromptPreview = buildNBestIcmPrompt(sorted, customLexicon);

  // Evaluate deterministic dictionary + technician lexicon across all N-best hypotheses first
  const candidates = sorted.map((hyp, idx) => {
    const { normalized, replacements } = applyPhoneticDictionary(hyp.transcript, customLexicon);
    const domainScore = scoreHvacDomainMatch(normalized, hyp.confidence);
    return {
      hyp,
      rank: idx + 1,
      normalized,
      replacements,
      domainScore,
    };
  });

  candidates.sort((a, b) => b.domainScore - a.domainScore);
  const bestLocal = candidates[0];

  const apiKey =
    options?.apiKey ??
    (typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_GEMINI_API_KEY as string | undefined)
      : undefined);

  if (apiKey && apiKey.trim().length > 0 && !options?.forceLocal) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey.trim())}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: xmlPromptPreview }] }],
            generationConfig: {
              temperature: 0.1,
              maxOutputTokens: 160,
            },
          }),
        }
      );

      if (response.ok) {
        const data = (await response.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const llmText = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (llmText && isLengthAndNumberPreserved(bestLocal.normalized, llmText)) {
          return {
            rawTop1,
            correctedText: llmText,
            selectedRank: 1,
            correctionSource: 'GEMINI_ICM',
            appliedReplacements: bestLocal.replacements,
            lengthPreserved: true,
            xmlPromptPreview,
          };
        }
      }
    } catch {
      // Gracefully fall back to deterministic local ICM corrector
    }
  }

  return {
    rawTop1,
    correctedText: bestLocal.normalized,
    selectedRank: bestLocal.rank,
    correctionSource: 'LOCAL_DICTIONARY_ICM',
    appliedReplacements: bestLocal.replacements,
    lengthPreserved: isLengthAndNumberPreserved(bestLocal.hyp.transcript, bestLocal.normalized),
    xmlPromptPreview,
  };
}
