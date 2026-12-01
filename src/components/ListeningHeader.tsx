import React, { useMemo, useState } from 'react';
import {
  Activity,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Globe,
  Headphones,
  Keyboard,
  Mic,
  MicOff,
  Package,
  Radio,
  RefreshCw,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import {
  getIndianLanguageProfile,
  INDIAN_LANGUAGES,
  type IndianLanguageCode,
} from '../data/indianLanguages';
import { getEnvDefaultLlmConfig, LLM_PROVIDER_PRESETS } from '../nlp/llmEngine';
import type {
  AsrCorrectionResult,
  ConversationTurn,
  DialoguePhase,
  EndpointingDecision,
  IncrementalBufferSnapshot,
  InstantaneousResponsePlan,
  LlmEngineConfig,
  LlmProvider,
} from '../types/dialogue';
import type {
  AsrProviderMode,
  TtsEngineMode,
  VoiceGenderMode,
  VoiceSettings,
} from '../voice/speechController';

interface ListeningHeaderProps {
  isListening: boolean;
  micNotice: string | null;
  phase: DialoguePhase;
  bufferSnapshot: IncrementalBufferSnapshot;
  endpointing: EndpointingDecision;
  lastCorrection: AsrCorrectionResult | null;
  conversationTurns?: ConversationTurn[];
  responsePlan: InstantaneousResponsePlan;
  voiceSettings: VoiceSettings;
  llmConfig?: LlmEngineConfig;
  llmStatusNotice?: string | null;
  isTestingLlm?: boolean;
  availableVoices: SpeechSynthesisVoice[];
  detectedLangNotice: string | null;
  asrAdapterLabel?: string | null;
  ttsSource?: 'CACHE' | 'NEURAL_EDGE' | 'OS_NATURAL' | null;
  ttsCacheCount?: number;
  isOnline?: boolean;
  pendingSyncCount?: number;
  pocketModeActive?: boolean;
  headsetEventNotice?: string | null;
  shortcutsOpen: boolean;
  onToggleShortcuts: () => void;
  onUpdateVoiceSettings: (next: Partial<VoiceSettings>) => void;
  onUpdateLlmConfig?: (next: Partial<LlmEngineConfig>) => void;
  onTestLlm?: () => void;
  onTestVoice: () => void;
  onClearTtsCache?: () => void;
  onTogglePocketMode?: () => void;
  onSyncNow?: () => void;
  onToggleMic: () => void;
  onSimulateBargeIn: () => void;
  onOpenInventory: () => void;
  onOpenTelemetry: () => void;
  onOpenLexicon: () => void;
  onSubmitManualUtterance: (text: string) => void;
  onResetTurn: () => void;
  inventoryLowCount: number;
  warrantyCount: number;
  customLexiconCount: number;
}

const PHASE_STYLES: Record<DialoguePhase, { label: string; badge: string; step: number }> = {
  CAPTURE: {
    label: 'CAPTURE',
    badge: 'bg-steel-soft text-steel border-steel/30',
    step: 1,
  },
  CONFIGURATION: {
    label: 'CONFIGURATION / PATCH',
    badge: 'bg-copper-soft text-copper border-copper/35',
    step: 2,
  },
  CONFIRMATION: {
    label: 'CONFIRMATION',
    badge: 'bg-sage-soft text-sage border-sage/35',
    step: 3,
  },
  FINAL_COMMIT: {
    label: 'FINAL_COMMIT GUARD',
    badge: 'bg-rust-soft text-rust border-rust/35',
    step: 4,
  },
};

const FSM_STEPS: { phase: DialoguePhase; num: string; short: string }[] = [
  { phase: 'CAPTURE', num: '01', short: 'Capture' },
  { phase: 'CONFIGURATION', num: '02', short: 'Patch' },
  { phase: 'CONFIRMATION', num: '03', short: 'Confirm' },
  { phase: 'FINAL_COMMIT', num: '04', short: 'Commit' },
];

const GENDER_OPTIONS: Array<{ id: VoiceGenderMode; label: string }> = [
  { id: 'female', label: 'Female' },
  { id: 'male', label: 'Male' },
  { id: 'auto', label: 'Auto' },
];

const SPEED_OPTIONS = [0.9, 1.05, 1.2, 1.35];

const SHORTCUT_ITEMS = [
  { key: 'M', desc: 'Toggle Hands-Free Mic' },
  { key: 'L', desc: 'Cycle Indian Language' },
  { key: 'B', desc: 'Simulate Barge-In Interrupt' },
  { key: 'C', desc: 'Confirm & Send Receipt' },
  { key: 'N', desc: 'Test Compressor Spike' },
  { key: 'K', desc: 'Open Adaptive Lexicon' },
  { key: 'O', desc: 'Scan AC Nameplate OCR' },
  { key: 'V', desc: 'Open Van Stock & Claims' },
  { key: 'T', desc: 'Open Research Telemetry' },
  { key: 'R', desc: 'Reset Current Job Card' },
  { key: '1–4', desc: 'Run Preset Scenarios 1–4' },
  { key: '?', desc: 'Toggle Shortcuts Help' },
];

const FEATURED_LANG_CODES: IndianLanguageCode[] = [
  'en-IN',
  'hi-IN',
  'ta-IN',
  'te-IN',
  'kn-IN',
  'ml-IN',
  'mr-IN',
  'bn-IN',
];

const ListeningHeaderInner: React.FC<ListeningHeaderProps> = ({
  isListening,
  micNotice,
  phase,
  bufferSnapshot,
  endpointing,
  lastCorrection,
  conversationTurns = [],
  responsePlan,
  voiceSettings,
  llmConfig,
  llmStatusNotice,
  isTestingLlm = false,
  availableVoices,
  detectedLangNotice,
  asrAdapterLabel,
  ttsSource,
  ttsCacheCount = 0,
  isOnline = true,
  pendingSyncCount = 0,
  pocketModeActive = false,
  headsetEventNotice,
  shortcutsOpen,
  onToggleShortcuts,
  onUpdateVoiceSettings,
  onUpdateLlmConfig,
  onTestLlm,
  onTestVoice,
  onClearTtsCache,
  onTogglePocketMode,
  onSyncNow,
  onToggleMic,
  onSimulateBargeIn,
  onOpenInventory,
  onOpenTelemetry,
  onOpenLexicon,
  onSubmitManualUtterance,
  onResetTurn,
  inventoryLowCount,
  warrantyCount,
  customLexiconCount,
}) => {
  const [diffExpanded, setDiffExpanded] = useState(false);
  const [voicePanelOpen, setVoicePanelOpen] = useState(false);
  const [manualText, setManualText] = useState('');
  const activeLlmConfig = llmConfig ?? getEnvDefaultLlmConfig();

  const phaseStyle = PHASE_STYLES[phase];
  const isTtsSpeaking = responsePlan.status === 'SPEAKING';
  const activeLang = useMemo(
    () => getIndianLanguageProfile(voiceSettings.language),
    [voiceSettings.language]
  );

  const sortedVoices = useMemo(() => {
    const targetPrefix = voiceSettings.language.toLowerCase().split('-')[0];
    return [...availableVoices].sort((a, b) => {
      const aMatch = a.lang.toLowerCase().startsWith(targetPrefix) ? 1 : 0;
      const bMatch = b.lang.toLowerCase().startsWith(targetPrefix) ? 1 : 0;
      if (aMatch !== bMatch) return bMatch - aMatch;
      const aIn = a.lang.toLowerCase().endsWith('-in') ? 1 : 0;
      const bIn = b.lang.toLowerCase().endsWith('-in') ? 1 : 0;
      return bIn - aIn;
    });
  }, [availableVoices, voiceSettings.language]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualText.trim()) return;
    onSubmitManualUtterance(manualText.trim());
    setManualText('');
  };

  const trpPct = Math.min(100, Math.round((endpointing.silenceWindowMs / 2200) * 100));

  return (
    <header className="space-y-3">
      {/* Top Field Dispatch Bar */}
      <div className="workbench-surface rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-copper/40 bg-copper text-[#FCFBF8] font-mono font-bold text-base tracking-tight">
            VL
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight text-ink leading-none">
                VayuLog
              </h1>
              <span className="hidden sm:inline-block rounded border border-paper-border bg-paper-well px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-ink-muted">
                Field Unit · en-IN
              </span>
            </div>
            <p className="text-[11px] font-medium text-ink-muted mt-0.5">
              Voice-First HVAC Job &amp; Warranty Logger
            </p>
          </div>
        </div>

        {/* 4-Phase FSM Stepper (Desktop/Tablet) */}
        <nav
          aria-label="Dialogue state phase"
          className="hidden md:flex items-center gap-1 rounded-lg border border-paper-border bg-paper-well/70 p-1"
        >
          {FSM_STEPS.map((s) => {
            const active = s.phase === phase;
            const passed = PHASE_STYLES[s.phase].step < phaseStyle.step;
            return (
              <div
                key={s.phase}
                className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-mono transition-colors ${
                  active
                    ? 'bg-paper-card border border-paper-border font-bold text-ink shadow-sm'
                    : passed
                      ? 'text-sage font-semibold'
                      : 'text-ink-subtle'
                }`}
              >
                <span className="text-[10px] opacity-75">{s.num}</span>
                <span>{s.short}</span>
              </div>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onOpenLexicon}
            className="relative flex items-center gap-1.5 rounded-lg border border-paper-border bg-paper-card hover:bg-paper-well px-2.5 sm:px-3 py-2 text-xs font-semibold text-ink transition-colors"
            aria-label="Open Adaptive Lexicon"
          >
            <BookOpen className="h-4 w-4 text-sage" />
            <span className="hidden sm:inline">Lexicon</span>
            <kbd className="hidden lg:inline-block rounded border border-paper-border bg-paper-well px-1 font-mono text-[9px] text-ink-subtle">
              K
            </kbd>
            {customLexiconCount > 0 && (
              <span className="ml-0.5 rounded-full bg-sage px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#FCFBF8]">
                {customLexiconCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenInventory}
            className="relative flex items-center gap-1.5 rounded-lg border border-paper-border bg-paper-card hover:bg-paper-well px-2.5 sm:px-3 py-2 text-xs font-semibold text-ink transition-colors"
            aria-label="Open Van Stock and Warranty Queue"
          >
            <Package className="h-4 w-4 text-copper" />
            <span className="hidden sm:inline">Van &amp; Claims</span>
            <kbd className="hidden lg:inline-block rounded border border-paper-border bg-paper-well px-1 font-mono text-[9px] text-ink-subtle">
              V
            </kbd>
            {(warrantyCount > 0 || inventoryLowCount > 0) && (
              <span className="ml-0.5 rounded-full bg-copper px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#FCFBF8]">
                {warrantyCount > 0 ? warrantyCount : `!${inventoryLowCount}`}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenTelemetry}
            className="flex items-center gap-1.5 rounded-lg border border-paper-border bg-paper-card hover:bg-paper-well px-2.5 sm:px-3 py-2 text-xs font-semibold text-ink transition-colors"
            aria-label="Open Research Telemetry"
          >
            <Activity className="h-4 w-4 text-steel" />
            <span className="hidden sm:inline">Telemetry</span>
            <kbd className="hidden lg:inline-block rounded border border-paper-border bg-paper-well px-1 font-mono text-[9px] text-ink-subtle">
              T
            </kbd>
          </button>

          <button
            type="button"
            onClick={onToggleShortcuts}
            className={`flex items-center gap-1 rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${
              shortcutsOpen
                ? 'border-copper bg-copper-soft text-copper'
                : 'border-paper-border bg-paper-card hover:bg-paper-well text-ink-muted hover:text-ink'
            }`}
            aria-label="Toggle Keyboard Shortcuts"
            title="Keyboard Shortcuts (?)"
          >
            <Keyboard className="h-4 w-4" />
            <span className="hidden sm:inline font-mono text-[11px]">?</span>
          </button>
        </div>
      </div>

      {/* Collapsible Keyboard Shortcuts Reference Strip */}
      {shortcutsOpen && (
        <div
          className="workbench-surface rounded-xl p-3 border-copper/40"
          role="region"
          aria-label="Keyboard Shortcuts Reference"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink">
              Field Keyboard Shortcuts
            </span>
            <button
              type="button"
              onClick={onToggleShortcuts}
              className="text-[11px] font-semibold text-ink-muted hover:text-ink"
            >
              Close (Esc)
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
            {SHORTCUT_ITEMS.map((item) => (
              <div
                key={item.key}
                className="flex items-center gap-2 rounded-md border border-paper-border bg-paper-well/60 px-2 py-1.5 text-[11px]"
              >
                <kbd className="rounded border border-paper-border bg-paper-card px-1.5 py-0.5 font-mono text-[10px] font-bold text-copper shrink-0">
                  {item.key}
                </kbd>
                <span className="text-ink-muted truncate">{item.desc}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Voice Console & Streaming Buffer Card */}
      <div className="workbench-surface rounded-xl p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div className="relative flex items-center justify-center shrink-0">
              {isListening && (
                <span className="absolute inset-0 rounded-full bg-copper/25 animate-pulse-ring" />
              )}
              <button
                type="button"
                onClick={onToggleMic}
                className={`relative z-10 flex h-16 w-16 items-center justify-center rounded-full border-2 font-bold transition-all active:scale-95 ${
                  isListening
                    ? 'border-copper bg-copper text-[#FCFBF8] shadow-md'
                    : 'border-paper-border bg-paper-well text-ink hover:border-copper/70'
                }`}
                aria-label={isListening ? 'Stop Listening' : 'Start Hands-Free Mic'}
                title="Toggle Mic (Shortcut: M)"
              >
                {isListening ? <Mic className="h-7 w-7" /> : <MicOff className="h-6 w-6 text-ink-muted" />}
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-bold tracking-wide ${phaseStyle.badge}`}
                >
                  <Radio className="h-3 w-3" />
                  {phaseStyle.label}
                </span>
                <span className="text-[11px] font-mono font-medium text-ink-muted">
                  {isListening
                    ? `MIC ACTIVE (${activeLang.code})`
                    : `STANDBY · ${activeLang.code}`}
                </span>
                <kbd className="hidden sm:inline-block rounded border border-paper-border bg-paper-well px-1.5 py-0.5 font-mono text-[10px] text-ink-subtle">
                  M: Mic
                </kbd>
              </div>
              <p className="text-xs text-ink-muted">
                {isListening
                  ? `Receiving & speaking in ${activeLang.name} (${activeLang.nativeName}) + English.`
                  : 'Tap Mic (or press M), pick an Indian language below, or run presets 1–4.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {/* Offline-First Network & IndexedDB Sync Pill */}
            <div className="flex items-center gap-1 rounded-lg border border-paper-border bg-paper-well/65 px-2 py-1.5 text-[11px] font-mono">
              {isOnline ? (
                <Wifi className="h-3.5 w-3.5 text-sage" />
              ) : (
                <WifiOff className="h-3.5 w-3.5 text-ochre" />
              )}
              <span className={isOnline ? 'text-sage font-semibold' : 'text-ochre font-bold'}>
                {isOnline ? 'Online' : 'Offline'}
              </span>
              {pendingSyncCount > 0 && (
                <>
                  <span className="text-ink-subtle">·</span>
                  <span className="font-bold text-copper">{pendingSyncCount} queued</span>
                  {onSyncNow && isOnline && (
                    <button
                      type="button"
                      onClick={onSyncNow}
                      className="ml-0.5 inline-flex items-center gap-0.5 rounded bg-copper px-1.5 py-0.5 text-[10px] font-bold text-[#FCFBF8] hover:bg-copper/90"
                      aria-label="Sync Offline Queue Now"
                    >
                      <RefreshCw className="h-2.5 w-2.5" />
                      Sync
                    </button>
                  )}
                </>
              )}
            </div>

            {onTogglePocketMode && (
              <button
                type="button"
                onClick={onTogglePocketMode}
                title="Bluetooth Neckband / Pocket Mode (Play/Pause: Mic or Barge-In · Next: Confirm · Prev: Hold)"
                aria-label="Toggle Bluetooth Neckband Pocket Mode"
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors shrink-0 ${
                  pocketModeActive
                    ? 'border-steel bg-steel text-[#FCFBF8]'
                    : 'border-paper-border bg-paper-card hover:bg-paper-well text-ink'
                }`}
              >
                <Headphones className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  {pocketModeActive ? 'Neckband ON' : 'Neckband'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onResetTurn}
              title="New Job Card (Shortcut: R)"
              className="flex items-center gap-1.5 rounded-lg border border-paper-border bg-paper-well/70 hover:bg-paper-well px-2.5 py-2 text-xs font-semibold text-ink-muted hover:text-ink transition-colors shrink-0"
              aria-label="Reset current job card"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Reset</span>
              <kbd className="hidden lg:inline-block rounded border border-paper-border bg-paper-card px-1 font-mono text-[9px] text-ink-subtle">
                R
              </kbd>
            </button>
          </div>
        </div>

        {headsetEventNotice && (
          <div className="mt-2.5 rounded-lg border border-steel/30 bg-steel-soft/75 px-3 py-1.5 text-[11px] font-mono font-medium text-steel">
            {headsetEventNotice}
          </div>
        )}

        {/* Indian Language Bar: English (Primary) + All Regional Indian Languages (Receiving & Speaking) */}
        <div className="mt-3 rounded-lg border border-paper-border bg-paper-well/55 p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-ink">
              <Globe className="h-3.5 w-3.5 text-copper shrink-0" />
              <span>Voice Receive &amp; Speak Language</span>
              <span className="rounded border border-paper-border bg-paper-card px-1.5 py-0.5 font-mono text-[10px] font-semibold text-steel">
                {activeLang.isPrimary ? 'Primary' : 'Regional Secondary'}
              </span>
              <kbd className="hidden lg:inline-block rounded border border-paper-border bg-paper-card px-1 font-mono text-[9px] text-ink-subtle">
                L
              </kbd>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onUpdateVoiceSettings({
                    autoDetectLanguage: !voiceSettings.autoDetectLanguage,
                  })
                }
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-bold transition-colors ${
                  voiceSettings.autoDetectLanguage
                    ? 'border-sage/40 bg-sage-soft text-sage'
                    : 'border-paper-border bg-paper-card text-ink-muted'
                }`}
                aria-label="Toggle Automatic Language Detection"
              >
                <Sparkles className="h-3 w-3" />
                Auto-Detect {voiceSettings.autoDetectLanguage ? 'ON' : 'OFF'}
              </button>

              <select
                value={voiceSettings.language}
                onChange={(e) =>
                  onUpdateVoiceSettings({
                    language: e.target.value as IndianLanguageCode,
                    voiceURI: null,
                  })
                }
                aria-label="Select Indian Voice Language"
                className="rounded-md border border-paper-border bg-paper-card px-2 py-1 text-xs font-semibold text-ink focus:border-copper focus:outline-none"
              >
                {INDIAN_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.nativeName} · {lang.name} ({lang.code})
                    {lang.isPrimary ? ' ★ Primary' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {detectedLangNotice && (
            <div className="mb-2 rounded border border-steel/30 bg-steel-soft/75 px-2.5 py-1 text-[11px] font-medium text-steel">
              {detectedLangNotice}
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {FEATURED_LANG_CODES.map((code) => {
              const lang = getIndianLanguageProfile(code);
              const selected = voiceSettings.language === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() =>
                    onUpdateVoiceSettings({ language: code, voiceURI: null })
                  }
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                    selected
                      ? 'border-copper bg-copper text-[#FCFBF8]'
                      : 'border-paper-border bg-paper-card text-ink hover:border-copper/60'
                  }`}
                >
                  <span>{lang.isPrimary ? 'English' : lang.nativeName}</span>
                  <span className="font-mono text-[9px] opacity-80">{lang.shortTag}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Interactive Quick Voice Command Chips (Localized to active language) */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-ink-subtle mr-1">
            Quick Say:
          </span>
          {activeLang.quickChips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              onClick={() => onSubmitManualUtterance(chip.phrase)}
              className="rounded-md border border-paper-border bg-paper-well/60 hover:bg-paper-well hover:border-copper/50 px-2.5 py-1 text-[11px] font-semibold text-ink transition-colors active:scale-95"
            >
              “{chip.label}”
            </button>
          ))}
        </div>

        {micNotice && (
          <div className="mt-3 rounded-lg border border-ochre/35 bg-ochre-soft px-3 py-2 text-xs font-medium text-ochre">
            {micNotice}
          </div>
        )}

        {/* Module 1 & 3: Streaming Transcript (Stable vs Unstable) + Dynamic Endpointing */}
        <div className="mt-3.5 workbench-well rounded-lg p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
              Incremental Buffer (K=2)
            </span>
            <div className="flex items-center gap-2 text-[11px] font-mono">
              <span className="text-ink-muted">
                Edit Overhead:{' '}
                <strong className="text-copper">{bufferSnapshot.editOverhead}</strong>
              </span>
              <span
                className={`rounded border px-1.5 py-0.5 font-semibold ${
                  endpointing.status === 'COMPLETE_SLOT_PHRASE'
                    ? 'border-sage/35 bg-sage-soft text-sage'
                    : endpointing.status === 'INCOMPLETE_CUE'
                      ? 'border-ochre/35 bg-ochre-soft text-ochre'
                      : 'border-paper-border bg-paper-card text-ink-muted'
                }`}
                title={endpointing.reason}
              >
                TRP: {endpointing.silenceWindowMs} ms
              </span>
            </div>
          </div>

          <div className="min-h-[2.25rem] text-sm leading-relaxed">
            {bufferSnapshot.stableText || bufferSnapshot.unstableTail ? (
              <>
                <span className="font-semibold text-ink">{bufferSnapshot.stableText}</span>
                {bufferSnapshot.stableText && bufferSnapshot.unstableTail ? ' ' : ''}
                {bufferSnapshot.unstableTail && (
                  <span className="italic text-ink-muted underline decoration-dotted decoration-ink-subtle">
                    {bufferSnapshot.unstableTail}
                  </span>
                )}
              </>
            ) : (
              <span className="text-ink-subtle italic text-xs">
                Waiting for speech stream... stable tokens solidify after K=2 matching frames.
              </span>
            )}
          </div>

          {/* Subtle TRP Window Meter */}
          <div className="mt-2 flex items-center gap-2">
            <div className="h-1.5 flex-1 rounded-full bg-paper-card border border-paper-border/70 overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  endpointing.status === 'COMPLETE_SLOT_PHRASE'
                    ? 'bg-sage'
                    : endpointing.status === 'INCOMPLETE_CUE'
                      ? 'bg-ochre'
                      : 'bg-steel/60'
                }`}
                style={{ width: `${trpPct}%` }}
              />
            </div>
            <span className="font-mono text-[10px] text-ink-subtle">
              {endpointing.status === 'COMPLETE_SLOT_PHRASE'
                ? 'Fast Turn (750ms)'
                : endpointing.status === 'INCOMPLETE_CUE'
                  ? 'Clause Hold (2200ms)'
                  : 'Neutral (1300ms)'}
            </span>
          </div>

          {/* Collapsible N-Best Correction Diff Pill (Module 4) */}
          {lastCorrection && lastCorrection.rawTop1 && (
            <div className="mt-2.5 pt-2 border-t border-paper-border">
              <button
                type="button"
                onClick={() => setDiffExpanded((v) => !v)}
                className="flex w-full items-center justify-between gap-2 text-left text-xs text-steel hover:text-ink transition-colors"
              >
                <span className="font-semibold truncate">
                  N-Best ICM Correction (
                  {lastCorrection.correctionSource === 'GEMINI_ICM' ? 'Gemini XML' : 'Local ICM'} ·
                  Rank #{lastCorrection.selectedRank})
                  {lastCorrection.appliedReplacements.length > 0 &&
                    ` · ${lastCorrection.appliedReplacements.length} fixed`}
                </span>
                {diffExpanded ? (
                  <ChevronUp className="h-4 w-4 shrink-0" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0" />
                )}
              </button>

              {diffExpanded && (
                <div className="mt-2 space-y-1.5 rounded-lg border border-paper-border bg-paper-card p-2.5 text-xs">
                  <div>
                    <span className="text-[10px] font-bold uppercase text-rust">
                      Raw Top-1 ASR:
                    </span>
                    <p className="font-mono text-ink-muted">{lastCorrection.rawTop1}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase text-sage">
                      Corrected (Length-Preserved={String(lastCorrection.lengthPreserved)}):
                    </span>
                    <p className="font-mono text-ink font-medium">
                      {lastCorrection.correctedText}
                    </p>
                  </div>
                  {lastCorrection.appliedReplacements.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {lastCorrection.appliedReplacements.map((rep, i) => (
                        <span
                          key={`${rep.from}-${i}`}
                          className="rounded border border-steel/30 bg-steel-soft px-1.5 py-0.5 font-mono text-[11px] text-steel"
                        >
                          {rep.from} → {rep.to}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Live Multi-Turn Conversation Continuity */}
        {conversationTurns.length > 1 && (
          <div
            className="mt-3 rounded-lg border border-paper-border bg-paper-card p-2.5 space-y-1.5"
            aria-label="Field Conversation Thread"
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-ink-muted">
                Conversation Follow-Through
              </span>
              <span className="text-[10px] font-mono text-ink-subtle">
                {Math.ceil(conversationTurns.length / 2)} turn{conversationTurns.length > 2 ? 's' : ''}
              </span>
            </div>
            <div className="space-y-1 max-h-28 overflow-y-auto pr-1">
              {conversationTurns
                .slice(0, -1)
                .slice(-4)
                .map((turn) => (
                  <div
                    key={turn.id}
                    className={`flex items-start gap-2 rounded-md px-2 py-1 text-xs ${
                      turn.role === 'tech'
                        ? 'bg-paper-well/60 text-ink'
                        : 'bg-sage-soft/50 text-ink border border-sage/20'
                    }`}
                  >
                    <span
                      className={`shrink-0 font-mono text-[10px] font-bold uppercase pt-0.5 ${
                        turn.role === 'tech' ? 'text-steel' : 'text-sage'
                      }`}
                    >
                      {turn.role === 'tech' ? 'You' : 'VayuLog'}
                    </span>
                    <span className="leading-snug">{turn.text}</span>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* Module 5: Interruptible TTS Bar + Voice Gender/Speed Controls */}
        <div
          className={`mt-3 rounded-lg border p-3 transition-colors ${
            isTtsSpeaking
              ? 'border-copper/50 bg-copper-soft/70'
              : responsePlan.status === 'INTERRUPTED'
                ? 'border-rust/40 bg-rust-soft/70'
                : 'border-paper-border bg-paper-well/45'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => onUpdateVoiceSettings({ muted: !voiceSettings.muted })}
                className="rounded-md border border-paper-border bg-paper-card p-1.5 text-ink-muted hover:text-ink transition-colors shrink-0"
                aria-label={voiceSettings.muted ? 'Unmute Voice Output' : 'Mute Voice Output'}
                title={voiceSettings.muted ? 'Unmute Voice' : 'Mute Voice'}
              >
                {voiceSettings.muted ? (
                  <VolumeX className="h-4 w-4 text-rust" />
                ) : (
                  <Volume2
                    className={`h-4 w-4 ${
                      isTtsSpeaking
                        ? 'text-copper animate-pulse'
                        : responsePlan.status === 'INTERRUPTED'
                          ? 'text-rust'
                          : 'text-ink-muted'
                    }`}
                  />
                )}
              </button>
              <div className="min-w-0">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-ink-muted block">
                  TTS Response Plan · {voiceSettings.muted ? 'MUTED' : responsePlan.status}
                  {ttsSource ? ` · ${ttsSource}` : ''}
                </span>
                <p className="text-xs font-medium text-ink truncate sm:whitespace-normal">
                  {responsePlan.text || 'Ready for voice log.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {/* Quick Female / Male / Auto Voice Switcher */}
              <div
                className="inline-flex rounded-lg border border-paper-border bg-paper-card p-0.5"
                role="group"
                aria-label="TTS Voice Gender"
              >
                {GENDER_OPTIONS.map((opt) => {
                  const active = voiceSettings.genderMode === opt.id && !voiceSettings.voiceURI;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdateVoiceSettings({ genderMode: opt.id, voiceURI: null })
                      }
                      className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                        active
                          ? 'bg-copper text-[#FCFBF8]'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setVoicePanelOpen((v) => !v)}
                className={`flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                  voicePanelOpen
                    ? 'border-steel bg-steel-soft text-steel'
                    : 'border-paper-border bg-paper-card hover:bg-paper-well text-ink-muted hover:text-ink'
                }`}
                aria-label="Configure Voice & Speed"
                title="Select specific OS voice & speed"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  Voice &amp; LLM
                  {activeLlmConfig.provider !== 'smart_local'
                    ? ` (${activeLlmConfig.provider})`
                    : ''}
                </span>
              </button>

              <button
                type="button"
                onClick={onSimulateBargeIn}
                title="Simulate Barge-In Interrupt (Shortcut: B)"
                className="flex items-center gap-1.5 rounded-lg border border-rust/40 bg-rust hover:bg-rust/90 active:scale-95 px-3 py-1.5 text-xs font-bold text-[#FCFBF8] shadow-sm transition-all"
              >
                <Zap className="h-3.5 w-3.5" />
                Simulate Barge-In Interrupt
                <kbd className="hidden lg:inline-block rounded bg-black/20 px-1 font-mono text-[9px]">
                  B
                </kbd>
              </button>
            </div>
          </div>

          {/* Expandable Voice, Edge ASR & Neural TTS Configuration */}
          {voicePanelOpen && (
            <div className="mt-2.5 pt-2.5 border-t border-paper-border space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 flex-1 min-w-[12rem]">
                  <span className="font-mono text-[10px] font-bold uppercase text-ink-muted shrink-0">
                    Speaker:
                  </span>
                  <select
                    value={voiceSettings.voiceURI ?? ''}
                    onChange={(e) =>
                      onUpdateVoiceSettings({
                        voiceURI: e.target.value ? e.target.value : null,
                      })
                    }
                    className="flex-1 rounded-md border border-paper-border bg-paper-card px-2 py-1 text-xs text-ink focus:border-copper focus:outline-none"
                    aria-label="Select System Voice"
                  >
                    <option value="">
                      Auto ({voiceSettings.genderMode === 'female' ? 'Female priority' : voiceSettings.genderMode === 'male' ? 'Male priority' : 'System default'})
                    </option>
                    {sortedVoices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </select>
                </label>

                <div className="flex items-center gap-1">
                  <span className="font-mono text-[10px] font-bold uppercase text-ink-muted mr-0.5">
                    Speed:
                  </span>
                  {SPEED_OPTIONS.map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => onUpdateVoiceSettings({ rate: spd })}
                      className={`rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold ${
                        Math.abs(voiceSettings.rate - spd) < 0.02
                          ? 'border-copper bg-copper text-[#FCFBF8]'
                          : 'border-paper-border bg-paper-card text-ink-muted hover:text-ink'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={onTestVoice}
                  className="rounded-md border border-sage/40 bg-sage-soft hover:bg-sage/20 px-2.5 py-1 text-[11px] font-bold text-sage transition-colors"
                >
                  Test Voice
                </button>
              </div>

              {/* Edge Streaming ASR & Neural TTS Adapter Settings */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-lg border border-paper-border bg-paper-card p-2.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-[10px] font-bold uppercase text-steel">
                      ASR Engine
                    </span>
                    {asrAdapterLabel && (
                      <span className="text-[10px] font-mono text-ink-subtle truncate max-w-[11rem]">
                        {asrAdapterLabel}
                      </span>
                    )}
                  </div>
                  <select
                    value={voiceSettings.asrMode}
                    onChange={(e) =>
                      onUpdateVoiceSettings({ asrMode: e.target.value as AsrProviderMode })
                    }
                    aria-label="Select ASR Provider Mode"
                    className="w-full rounded border border-paper-border bg-paper px-2 py-1 text-[11px] font-semibold text-ink focus:border-steel focus:outline-none"
                  >
                    <option value="auto">Auto (Edge WS → Web Speech → Offline DSP)</option>
                    <option value="edge_ws">Edge WebSocket (IndicConformer / Whisper / Sarvam)</option>
                    <option value="web_speech">Browser Web Speech API</option>
                    <option value="offline_vad">Offline AudioWorklet VAD Mode</option>
                  </select>
                  <input
                    type="text"
                    value={voiceSettings.edgeAsrWsUrl}
                    onChange={(e) => onUpdateVoiceSettings({ edgeAsrWsUrl: e.target.value })}
                    placeholder="wss://edge-asr.local/ws (optional)"
                    aria-label="Edge ASR WebSocket URL"
                    className="w-full rounded border border-paper-border bg-paper px-2 py-1 font-mono text-[11px] text-ink placeholder:text-ink-subtle focus:border-steel focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-[10px] font-bold uppercase text-copper">
                      Neural TTS Engine
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] text-ink-subtle">
                        Cache: {ttsCacheCount}
                      </span>
                      {onClearTtsCache && ttsCacheCount > 0 && (
                        <button
                          type="button"
                          onClick={onClearTtsCache}
                          className="text-[10px] font-semibold text-rust hover:underline"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                  <select
                    value={voiceSettings.ttsMode}
                    onChange={(e) =>
                      onUpdateVoiceSettings({ ttsMode: e.target.value as TtsEngineMode })
                    }
                    aria-label="Select TTS Engine Mode"
                    className="w-full rounded border border-paper-border bg-paper px-2 py-1 text-[11px] font-semibold text-ink focus:border-copper focus:outline-none"
                  >
                    <option value="auto">Auto (Neural Cache → Edge → OS Natural)</option>
                    <option value="neural_edge">Neural Edge + Offline Cache</option>
                    <option value="os_natural">OS Natural Voice Only</option>
                  </select>
                  <input
                    type="text"
                    value={voiceSettings.neuralTtsUrl}
                    onChange={(e) => onUpdateVoiceSettings({ neuralTtsUrl: e.target.value })}
                    placeholder="https://neural-tts.local/speak (optional)"
                    aria-label="Neural TTS Endpoint URL"
                    className="w-full rounded border border-paper-border bg-paper px-2 py-1 font-mono text-[11px] text-ink placeholder:text-ink-subtle focus:border-copper focus:outline-none"
                  />
                </div>
              </div>

              {/* Conversational LLM Brain Engine (Ollama / Gemini / Groq / OpenAI-Compat / Local) */}
              {onUpdateLlmConfig && (
                <div className="rounded-lg border border-paper-border bg-paper-card p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-sage" />
                      <span className="font-mono text-[10px] font-bold uppercase text-sage">
                        Dialogue LLM Brain Engine
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {llmStatusNotice && (
                        <span className="font-mono text-[10px] text-steel truncate max-w-[16rem]">
                          {llmStatusNotice}
                        </span>
                      )}
                      {onTestLlm && (
                        <button
                          type="button"
                          onClick={onTestLlm}
                          disabled={isTestingLlm}
                          className="rounded border border-sage/40 bg-sage-soft hover:bg-sage/20 px-2 py-0.5 text-[10px] font-bold text-sage disabled:opacity-50"
                        >
                          {isTestingLlm ? 'Testing...' : 'Test LLM'}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      value={activeLlmConfig.provider}
                      onChange={(e) =>
                        onUpdateLlmConfig({ provider: e.target.value as LlmProvider })
                      }
                      aria-label="Select LLM Provider"
                      className="rounded border border-paper-border bg-paper px-2 py-1 text-[11px] font-semibold text-ink focus:border-sage focus:outline-none"
                    >
                      {(Object.keys(LLM_PROVIDER_PRESETS) as LlmProvider[]).map((pid) => (
                        <option key={pid} value={pid}>
                          {LLM_PROVIDER_PRESETS[pid].label}
                        </option>
                      ))}
                    </select>

                    <input
                      type="text"
                      value={activeLlmConfig.model}
                      onChange={(e) => onUpdateLlmConfig({ model: e.target.value })}
                      placeholder="Model (e.g. qwen2.5:3b)"
                      aria-label="LLM Model Name"
                      className="rounded border border-paper-border bg-paper px-2 py-1 font-mono text-[11px] text-ink placeholder:text-ink-subtle focus:border-sage focus:outline-none"
                    />

                    {activeLlmConfig.provider !== 'smart_local' && (
                      <input
                        type={LLM_PROVIDER_PRESETS[activeLlmConfig.provider].needsKey ? 'password' : 'text'}
                        value={
                          LLM_PROVIDER_PRESETS[activeLlmConfig.provider].needsKey
                            ? activeLlmConfig.apiKey
                            : activeLlmConfig.baseUrl
                        }
                        onChange={(e) =>
                          LLM_PROVIDER_PRESETS[activeLlmConfig.provider].needsKey
                            ? onUpdateLlmConfig({ apiKey: e.target.value })
                            : onUpdateLlmConfig({ baseUrl: e.target.value })
                        }
                        placeholder={
                          LLM_PROVIDER_PRESETS[activeLlmConfig.provider].needsKey
                            ? 'API key (saved locally)'
                            : 'http://localhost:11434/api/chat'
                        }
                        aria-label={
                          LLM_PROVIDER_PRESETS[activeLlmConfig.provider].needsKey
                            ? 'LLM API Key'
                            : 'LLM Base URL'
                        }
                        className="rounded border border-paper-border bg-paper px-2 py-1 font-mono text-[11px] text-ink placeholder:text-ink-subtle focus:border-sage focus:outline-none"
                      />
                    )}
                  </div>

                  {activeLlmConfig.provider === 'openai_compat' && (
                    <input
                      type="text"
                      value={activeLlmConfig.baseUrl}
                      onChange={(e) => onUpdateLlmConfig({ baseUrl: e.target.value })}
                      placeholder="https://api.openai.com/v1/chat/completions"
                      aria-label="Custom OpenAI-Compatible Endpoint URL"
                      className="w-full rounded border border-paper-border bg-paper px-2 py-1 font-mono text-[11px] text-ink placeholder:text-ink-subtle focus:border-sage focus:outline-none"
                    />
                  )}

                  <p className="text-[10px] text-ink-subtle">
                    {LLM_PROVIDER_PRESETS[activeLlmConfig.provider].hint}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Quick Text/Voice Command Injection Input */}
        <form onSubmit={handleManualSubmit} className="mt-3 flex gap-2">
          <input
            type="text"
            value={manualText}
            onChange={(e) => setManualText(e.target.value)}
            placeholder='Speak or type test phrase (e.g. "Change gas to 120 PSI" or "Confirm")'
            className="flex-1 rounded-lg border border-paper-border bg-paper-card px-3 py-2 text-xs text-ink placeholder:text-ink-subtle focus:border-copper focus:outline-none"
          />
          <button
            type="submit"
            className="flex items-center gap-1.5 rounded-lg border border-paper-border bg-paper-well hover:border-copper px-3.5 py-2 text-xs font-bold text-ink transition-colors active:scale-95"
          >
            <Send className="h-3.5 w-3.5 text-copper" />
            Send
          </button>
        </form>
      </div>
    </header>
  );
};

export const ListeningHeader = React.memo(ListeningHeaderInner);
