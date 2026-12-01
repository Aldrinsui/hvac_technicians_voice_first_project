import React, { useMemo, useState } from 'react';
import {
  Activity,
  BookOpen,
  Headphones,
  Keyboard,
  Mic,
  MicOff,
  Package,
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

const PHASE_STYLES: Record<DialoguePhase, { label: string; badge: string }> = {
  CAPTURE: { label: 'Ready', badge: 'bg-steel-soft text-steel border-steel/30' },
  CONFIGURATION: { label: 'Editing', badge: 'bg-copper-soft text-copper border-copper/35' },
  CONFIRMATION: { label: 'Review', badge: 'bg-sage-soft text-sage border-sage/35' },
  FINAL_COMMIT: { label: 'Confirm Bill', badge: 'bg-rust-soft text-rust border-rust/35' },
};

const GENDER_OPTIONS: Array<{ id: VoiceGenderMode; label: string }> = [
  { id: 'female', label: 'Female' },
  { id: 'male', label: 'Male' },
  { id: 'auto', label: 'Auto' },
];

const SPEED_OPTIONS = [0.9, 1.05, 1.2, 1.35];

const SHORTCUT_ITEMS = [
  { key: 'M', desc: 'Mic On / Off' },
  { key: 'L', desc: 'Cycle Language' },
  { key: 'B', desc: 'Interrupt Speech' },
  { key: 'C', desc: 'Confirm Receipt' },
  { key: 'N', desc: 'Noise Spike Sim' },
  { key: 'K', desc: 'Adaptive Lexicon' },
  { key: 'O', desc: 'Scan Sticker OCR' },
  { key: 'V', desc: 'Van & Claims' },
  { key: 'T', desc: 'Research Telemetry' },
  { key: 'R', desc: 'New / Reset' },
  { key: '1–4', desc: 'Run Presets 1–4' },
  { key: '?', desc: 'Shortcuts Help' },
];

const ListeningHeaderInner: React.FC<ListeningHeaderProps> = ({
  isListening,
  micNotice,
  phase,
  bufferSnapshot,
  conversationTurns = [],
  responsePlan,
  voiceSettings,
  llmConfig,
  llmStatusNotice,
  isTestingLlm = false,
  availableVoices,
  detectedLangNotice,
  asrAdapterLabel,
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

  const liveDraft = [bufferSnapshot.stableText, bufferSnapshot.unstableTail]
    .filter(Boolean)
    .join(' ')
    .trim();
  const lastTechTurn = [...conversationTurns].reverse().find((t) => t.role === 'tech')?.text;
  const showLiveStream = Boolean(liveDraft && liveDraft !== lastTechTurn);

  return (
    <header className="space-y-3">
      {/* Slim Top Navigation Bar */}
      <div className="workbench-surface rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-copper/40 bg-copper text-[#FCFBF8] font-mono font-bold text-sm tracking-tight">
            VL
          </div>
          <div className="flex items-center gap-2">
            <h1 className="text-base sm:text-lg font-bold tracking-tight text-ink leading-none">
              VayuLog
            </h1>
            <span
              className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${phaseStyle.badge}`}
            >
              {phaseStyle.label}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Online / Offline & Queue Sync */}
          <div className="flex items-center gap-1 rounded-lg border border-paper-border bg-paper-well/65 px-2 py-1.5 text-[11px] font-mono">
            {isOnline ? (
              <Wifi className="h-3.5 w-3.5 text-sage" />
            ) : (
              <WifiOff className="h-3.5 w-3.5 text-ochre" />
            )}
            <span className={isOnline ? 'text-sage font-semibold hidden sm:inline' : 'text-ochre font-bold'}>
              {isOnline ? 'Online' : 'Offline'}
            </span>
            {pendingSyncCount > 0 && (
              <>
                <span className="text-copper font-bold">{pendingSyncCount}</span>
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

          <button
            type="button"
            onClick={onOpenLexicon}
            className="flex items-center gap-1.5 rounded-lg border border-paper-border bg-paper-card hover:bg-paper-well px-2.5 py-1.5 text-xs font-semibold text-ink transition-colors"
            aria-label="Open Adaptive Lexicon"
          >
            <BookOpen className="h-3.5 w-3.5 text-sage" />
            <span className="hidden sm:inline">Lexicon</span>
            {customLexiconCount > 0 && (
              <span className="rounded-full bg-sage px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#FCFBF8]">
                {customLexiconCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenInventory}
            className="flex items-center gap-1.5 rounded-lg border border-paper-border bg-paper-card hover:bg-paper-well px-2.5 py-1.5 text-xs font-semibold text-ink transition-colors"
            aria-label="Open Van Stock and Warranty Queue"
          >
            <Package className="h-3.5 w-3.5 text-copper" />
            <span className="hidden sm:inline">Van</span>
            {(warrantyCount > 0 || inventoryLowCount > 0) && (
              <span className="rounded-full bg-copper px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#FCFBF8]">
                {warrantyCount > 0 ? warrantyCount : `!${inventoryLowCount}`}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenTelemetry}
            className="flex items-center justify-center rounded-lg border border-paper-border bg-paper-card hover:bg-paper-well p-1.5 text-ink-muted hover:text-ink transition-colors"
            aria-label="Open Research Telemetry"
            title="Telemetry (T)"
          >
            <Activity className="h-4 w-4 text-steel" />
          </button>

          <button
            type="button"
            onClick={onToggleShortcuts}
            className={`flex items-center justify-center rounded-lg border p-1.5 text-xs font-semibold transition-colors ${
              shortcutsOpen
                ? 'border-copper bg-copper-soft text-copper'
                : 'border-paper-border bg-paper-card hover:bg-paper-well text-ink-muted hover:text-ink'
            }`}
            aria-label="Toggle Keyboard Shortcuts"
            title="Keyboard Shortcuts (?)"
          >
            <Keyboard className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Collapsible Keyboard Shortcuts Reference */}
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
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {SHORTCUT_ITEMS.map((item) => (
              <div
                key={item.key}
                className="flex items-center gap-2 rounded-md border border-paper-border bg-paper-well/60 px-2 py-1 text-[11px]"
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

      {/* Focused Voice & Conversation Card */}
      <div className="workbench-surface rounded-xl p-4 space-y-3">
        {/* Top Row: Mic + Minimal Language + Neckband + Reset */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="relative flex items-center justify-center shrink-0">
              {isListening && (
                <span className="absolute inset-0 rounded-full bg-copper/25 animate-pulse-ring" />
              )}
              <button
                type="button"
                onClick={onToggleMic}
                className={`relative z-10 flex h-13 w-13 sm:h-14 sm:w-14 items-center justify-center rounded-full border-2 font-bold transition-all active:scale-95 ${
                  isListening
                    ? 'border-copper bg-copper text-[#FCFBF8] shadow-md'
                    : 'border-paper-border bg-paper-well text-ink hover:border-copper/70'
                }`}
                aria-label={isListening ? 'Stop Listening' : 'Start Hands-Free Mic'}
                title="Toggle Mic (M)"
              >
                {isListening ? <Mic className="h-6 w-6" /> : <MicOff className="h-5 w-5 text-ink-muted" />}
              </button>
            </div>

            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-ink">
                  {isListening ? `Listening · ${activeLang.nativeName}` : 'Tap mic or type to talk'}
                </span>
                <span className="hidden sm:inline font-mono text-[10px] text-ink-subtle">
                  {activeLang.code}
                </span>
              </div>
              <p className="text-[11px] text-ink-muted mt-0.5">
                {detectedLangNotice ||
                  (isListening
                    ? 'Speak naturally — English or any regional Indian language.'
                    : 'Press M for hands-free voice, or type below.')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <select
              value={voiceSettings.language}
              onChange={(e) =>
                onUpdateVoiceSettings({
                  language: e.target.value as IndianLanguageCode,
                  voiceURI: null,
                })
              }
              aria-label="Select Indian Voice Language"
              className="rounded-lg border border-paper-border bg-paper-card px-2 py-1.5 text-xs font-semibold text-ink focus:border-copper focus:outline-none max-w-[10.5rem]"
            >
              {INDIAN_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.isPrimary ? 'English' : lang.nativeName} ({lang.shortTag})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() =>
                onUpdateVoiceSettings({
                  autoDetectLanguage: !voiceSettings.autoDetectLanguage,
                })
              }
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-bold transition-colors ${
                voiceSettings.autoDetectLanguage
                  ? 'border-sage/40 bg-sage-soft text-sage'
                  : 'border-paper-border bg-paper-card text-ink-muted'
              }`}
              aria-label="Toggle Automatic Language Detection"
              title="Automatically switch to the Indian language you speak"
            >
              <Sparkles className="h-3 w-3" />
              <span className="hidden sm:inline">
                {voiceSettings.autoDetectLanguage ? 'Auto' : 'Manual'}
              </span>
            </button>

            {onTogglePocketMode && (
              <button
                type="button"
                onClick={onTogglePocketMode}
                title="Bluetooth Neckband Pocket Mode"
                aria-label="Toggle Bluetooth Neckband Pocket Mode"
                className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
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
              title="Reset / New Conversation (R)"
              className="flex items-center gap-1 rounded-lg border border-paper-border bg-paper-well/70 hover:bg-paper-well px-2.5 py-1.5 text-xs font-semibold text-ink-muted hover:text-ink transition-colors"
              aria-label="Reset current job card"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          </div>
        </div>

        {(micNotice || headsetEventNotice) && (
          <div className="rounded-lg border border-steel/30 bg-steel-soft/65 px-3 py-1.5 text-xs text-steel">
            {micNotice || headsetEventNotice}
          </div>
        )}

        {/* Clean Multi-Turn Conversation Continuity */}
        {(conversationTurns.length > 1 || showLiveStream) && (
          <div
            className="rounded-lg border border-paper-border bg-paper-well/40 p-2.5 space-y-1.5 max-h-36 overflow-y-auto"
            aria-label="Field Conversation Thread"
          >
            {conversationTurns
              .slice(0, -1)
              .slice(-4)
              .map((turn) => (
                <div
                  key={turn.id}
                  className={`flex items-start gap-2 rounded-md px-2.5 py-1 text-xs ${
                    turn.role === 'tech'
                      ? 'bg-paper-card text-ink border border-paper-border/70'
                      : 'bg-sage-soft/45 text-ink'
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

            {showLiveStream && (
              <div className="flex items-start gap-2 rounded-md bg-paper-card border border-copper/35 px-2.5 py-1 text-xs">
                <span className="shrink-0 font-mono text-[10px] font-bold uppercase pt-0.5 text-copper">
                  Hearing
                </span>
                <span className="text-ink">{liveDraft}</span>
              </div>
            )}
          </div>
        )}

        {/* Latest Spoken / Active Reply + Compact Voice & LLM Strip */}
        <div
          className={`rounded-lg border px-3 py-2.5 transition-colors ${
            isTtsSpeaking
              ? 'border-copper/50 bg-copper-soft/65'
              : responsePlan.status === 'INTERRUPTED'
                ? 'border-rust/40 bg-rust-soft/65'
                : 'border-paper-border bg-paper-well/40'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => onUpdateVoiceSettings({ muted: !voiceSettings.muted })}
                className="rounded-md border border-paper-border bg-paper-card p-1.5 text-ink-muted hover:text-ink transition-colors shrink-0 mt-0.5"
                aria-label={voiceSettings.muted ? 'Unmute Voice Output' : 'Mute Voice Output'}
                title={voiceSettings.muted ? 'Unmute Voice' : 'Mute Voice'}
              >
                {voiceSettings.muted ? (
                  <VolumeX className="h-3.5 w-3.5 text-rust" />
                ) : (
                  <Volume2
                    className={`h-3.5 w-3.5 ${
                      isTtsSpeaking ? 'text-copper animate-pulse' : 'text-sage'
                    }`}
                  />
                )}
              </button>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink leading-snug">
                  {responsePlan.text || 'Say hi, ask a question, or describe a job whenever ready.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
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
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors ${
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
                className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                  voicePanelOpen
                    ? 'border-steel bg-steel-soft text-steel'
                    : 'border-paper-border bg-paper-card hover:bg-paper-well text-ink-muted hover:text-ink'
                }`}
                aria-label="Configure Voice & Speed"
                title="Voice, Speed & LLM Engine"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  Voice &amp; LLM
                  {activeLlmConfig.provider !== 'smart_local'
                    ? ` (${activeLlmConfig.provider})`
                    : ''}
                </span>
              </button>

              {isTtsSpeaking && (
                <button
                  type="button"
                  onClick={onSimulateBargeIn}
                  title="Interrupt Speech (B)"
                  className="flex items-center gap-1 rounded-lg border border-rust/40 bg-rust hover:bg-rust/90 px-2.5 py-1 text-[11px] font-bold text-[#FCFBF8]"
                >
                  <Zap className="h-3 w-3" />
                  Stop
                </button>
              )}
            </div>
          </div>

          {/* Expandable Voice, Speech Stack & LLM Engine Panel */}
          {voicePanelOpen && (
            <div className="mt-3 pt-3 border-t border-paper-border space-y-2.5 text-xs">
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

        {/* Clean Talk / Type Input */}
        <form onSubmit={handleManualSubmit} className="flex gap-2">
          <input
            type="text"
            value={manualText}
            onChange={(e) => setManualText(e.target.value)}
            placeholder="Talk naturally or log a job (e.g. 'LG 1.5 Ton R32 115 PSI 1800 UPI')..."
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
