/**
 * Core Domain & Research Telemetry Types for VayuLog
 * Maps directly to Modules 1–6 across the 8 cited conversational AI papers.
 */

export type DialoguePhase =
  | 'CAPTURE'
  | 'CONFIGURATION'
  | 'CONFIRMATION'
  | 'FINAL_COMMIT';

export type SlotName =
  | 'brand'
  | 'tonnage'
  | 'acType'
  | 'refrigerant'
  | 'pressurePsi'
  | 'partReplaced'
  | 'serviceChargeInr'
  | 'paymentMode'
  | 'warrantyFlag';

export type PaymentMode = 'UPI' | 'Cash' | 'Card' | 'Pending';

/**
 * Module 5 (Shah): Decoupled Transactional State Store
 * MUST NEVER be mutated or cleared solely by a TTS barge-in interruption.
 */
export interface StableJobCardState {
  brand: string | null;
  tonnage: string | null;
  acType: string | null;
  refrigerant: string | null;
  pressurePsi: number | null;
  partReplaced: string | null;
  serviceChargeInr: number | null;
  paymentMode: PaymentMode | null;
  warrantyFlag: boolean;
  modelNumber?: string | null;
  serialNumber?: string | null;
  confidence: Record<SlotName, number>;
  lastPatchedSlots: SlotName[];
  updatedAt: number;
}

export type CustomLexiconCategory = 'part' | 'distributor' | 'charge' | 'unit';

export interface CustomLexiconEntry {
  id: string;
  from: string;
  to: string;
  category: CustomLexiconCategory;
  createdAt: number;
}

export interface NameplateParseResult {
  brand: string | null;
  modelNumber: string | null;
  serialNumber: string | null;
  tonnage: string | null;
  acType: string | null;
  refrigerant: string | null;
  rawText: string;
  source: 'GEMINI_VISION' | 'BROWSER_OCR' | 'TEXT_PARSER';
}

export type ResponsePlanStatus = 'IDLE' | 'SPEAKING' | 'INTERRUPTED' | 'COMPLETED';

/**
 * Module 5 (Shah): Ephemeral Output Plan Store
 * Isolated from StableJobCardState so speechSynthesis.cancel() leaves job data intact.
 */
export interface InstantaneousResponsePlan {
  utteranceId: string;
  text: string;
  isInterruptible: boolean;
  status: ResponsePlanStatus;
  startedAt: number | null;
  interruptedAt: number | null;
}

/**
 * Module 4 (Ma et al., 2023): Ranked ASR N-Best Hypothesis (N <= 5)
 */
export interface NBestHypothesis {
  transcript: string;
  confidence: number;
  rank: number;
}

/**
 * Module 1 (Addlesee, Yu, & Eshghi, COLING 2020): Incremental Stability Buffer Snapshot
 */
export interface IncrementalBufferSnapshot {
  stableText: string;
  unstableTail: string;
  editOverhead: number;
  totalTokensCommitted: number;
  frameCount: number;
}

/**
 * Module 2 (Bekal et al., Interspeech 2022): Acoustic Features from Web Audio AnalyserNode
 */
export interface AcousticFeatures {
  vocalBandEnergy: number; // 300 Hz - 3400 Hz
  compressorBandEnergy: number; // 50 Hz - 250 Hz
  vocalToNoiseRatio: number; // Ratio of vocal formants to machinery hum
  spectralFlux: number; // Temporal syllabic modulation (0..1)
  rmsEnergy: number; // Normalized overall amplitude (0..1)
}

export interface BargeInContext {
  phase: DialoguePhase;
  isTtsSpeaking: boolean;
  hasExpectedKeyword: boolean;
  keywordMatched: string | null;
}

export interface BargeInDecision {
  bargeInScore: number; // 0.0 to 1.0
  isIntentionalBargeIn: boolean; // True iff bargeInScore >= 0.72
  threshold: number;
  reason: string;
  acousticScore: number;
  contextScore: number;
  features: AcousticFeatures;
  timestamp: number;
}

/**
 * Module 3 (Skantze, 2020): Syntactic Endpointing Decision
 */
export interface EndpointingDecision {
  silenceWindowMs: number;
  status: 'INCOMPLETE_CUE' | 'COMPLETE_SLOT_PHRASE' | 'NEUTRAL';
  matchedCue: string | null;
  reason: string;
}

/**
 * Module 4 (Ma et al., 2023 + Shankar et al., 2024): Post-ASR Correction Output
 */
export interface AsrCorrectionResult {
  rawTop1: string;
  correctedText: string;
  selectedRank: number;
  correctionSource: 'GEMINI_ICM' | 'LOCAL_DICTIONARY_ICM';
  appliedReplacements: Array<{ from: string; to: string }>;
  lengthPreserved: boolean;
  xmlPromptPreview: string;
}

export type DialogueIntent =
  | 'LOG_SLOTS'
  | 'PATCH_EDIT'
  | 'CONFIRM'
  | 'CANCEL'
  | 'AMBIGUOUS'
  | 'NONE';

/**
 * Module 6 (Qin et al., 2023 + Yang et al., 2025): Typed Slot Extraction Result
 */
export interface SlotExtractionResult {
  slots: Partial<Omit<StableJobCardState, 'confidence' | 'lastPatchedSlots' | 'updatedAt'>>;
  confidence: Partial<Record<SlotName, number>>;
  missingRequiredSlots: Array<'brand' | 'pressurePsi' | 'serviceChargeInr'>;
  lowConfidenceSlots: SlotName[];
  targetedFollowUpPrompt: string | null;
  detectedIntent: DialogueIntent;
  extractionSource: 'GEMINI' | 'LOCAL_DETERMINISTIC';
}

export interface TelemetryEvent {
  id: string;
  timestamp: number;
  module: string;
  message: string;
  kind: 'info' | 'warn' | 'success' | 'noise_suppressed' | 'barge_in';
}

export interface TelemetryState {
  totalSessions: number;
  completedTasks: number;
  taskCompletionRate: number;
  lastSlotF1: number | null;
  averageSlotF1: number | null;
  f1History: number[];
  bargeInLatenciesMs: number[];
  lastBargeInLatencyMs: number | null;
  suppressedNoiseEvents: number;
  validBargeIns: number;
  editOverheadCount: number;
  lastAsrDiff: {
    rawTop1: string;
    correctedText: string;
    replacements: Array<{ from: string; to: string }>;
  } | null;
  recentEvents: TelemetryEvent[];
}

export interface VanInventoryItem {
  id: string;
  name: string;
  sku: string;
  aliases: string[];
  quantity: number;
  minThreshold: number;
  unitCostInr: number;
}

export interface WarrantyClaim {
  id: string;
  jobCardId: string;
  brand: string;
  partReplaced: string;
  acModelInfo: string;
  claimStatus: 'QUEUED' | 'SUBMITTED' | 'APPROVED';
  createdAt: number;
}

export interface CompletedJobCard {
  id: string;
  jobCard: StableJobCardState;
  customerPhone?: string;
  completedAt: number;
  receiptText: string;
}

export type OfflineSyncKind = 'JOB_COMMIT' | 'STOCK_DEDUCT' | 'WARRANTY_CLAIM';
export type OfflineSyncStatus = 'PENDING' | 'SYNCED' | 'FAILED';

export interface OfflineSyncRecord {
  id: string;
  kind: OfflineSyncKind;
  summary: string;
  payload: unknown;
  status: OfflineSyncStatus;
  createdAt: number;
  syncedAt: number | null;
  retryCount: number;
}

export type DialogueTurnKind = 'JOB_LOG' | 'CONVERSATIONAL' | 'CONFIRMATION' | 'DISAMBIGUATION';

export interface ConversationTurn {
  id: string;
  role: 'tech' | 'assistant';
  text: string;
  language: string;
  kind: DialogueTurnKind;
  timestamp: number;
}

export type LlmProvider =
  | 'smart_local'
  | 'ollama'
  | 'gemini'
  | 'groq'
  | 'openai_compat';

export interface LlmEngineConfig {
  provider: LlmProvider;
  baseUrl: string;
  model: string;
  apiKey: string;
  temperature: number;
}

export interface LlmTurnResult {
  reply: string;
  providerUsed: LlmProvider;
  modelUsed: string;
  latencyMs: number;
  extractedSlots?: Partial<Omit<StableJobCardState, 'confidence' | 'lastPatchedSlots' | 'updatedAt'>>;
}
