import React, { useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Mic,
  MicOff,
  Package,
  Radio,
  RotateCcw,
  Send,
  Volume2,
  Zap,
} from 'lucide-react';
import type {
  AsrCorrectionResult,
  DialoguePhase,
  EndpointingDecision,
  IncrementalBufferSnapshot,
  InstantaneousResponsePlan,
} from '../types/dialogue';

interface ListeningHeaderProps {
  isListening: boolean;
  micNotice: string | null;
  phase: DialoguePhase;
  bufferSnapshot: IncrementalBufferSnapshot;
  endpointing: EndpointingDecision;
  lastCorrection: AsrCorrectionResult | null;
  responsePlan: InstantaneousResponsePlan;
  onToggleMic: () => void;
  onSimulateBargeIn: () => void;
  onOpenInventory: () => void;
  onOpenTelemetry: () => void;
  onSubmitManualUtterance: (text: string) => void;
  onResetTurn: () => void;
  inventoryLowCount: number;
  warrantyCount: number;
}

const PHASE_STYLES: Record<DialoguePhase, { label: string; badge: string }> = {
  CAPTURE: {
    label: 'CAPTURE',
    badge: 'bg-sky-500/20 text-sky-300 border-sky-400/50',
  },
  CONFIGURATION: {
    label: 'CONFIGURATION / PATCH',
    badge: 'bg-amber-500/20 text-amber-300 border-amber-400/50',
  },
  CONFIRMATION: {
    label: 'CONFIRMATION',
    badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50',
  },
  FINAL_COMMIT: {
    label: 'FINAL_COMMIT GUARD',
    badge: 'bg-rose-500/20 text-rose-300 border-rose-400/50',
  },
};

export const ListeningHeader: React.FC<ListeningHeaderProps> = ({
  isListening,
  micNotice,
  phase,
  bufferSnapshot,
  endpointing,
  lastCorrection,
  responsePlan,
  onToggleMic,
  onSimulateBargeIn,
  onOpenInventory,
  onOpenTelemetry,
  onSubmitManualUtterance,
  onResetTurn,
  inventoryLowCount,
  warrantyCount,
}) => {
  const [diffExpanded, setDiffExpanded] = useState(false);
  const [manualText, setManualText] = useState('');

  const phaseStyle = PHASE_STYLES[phase];
  const isTtsSpeaking = responsePlan.status === 'SPEAKING';

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualText.trim()) return;
    onSubmitManualUtterance(manualText.trim());
    setManualText('');
  };

  return (
    <header className="space-y-3">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400 text-slate-950 font-black text-lg shadow-lg shadow-amber-500/20">
            V
          </div>
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-white leading-none">
              VayuLog
            </h1>
            <p className="text-[11px] font-medium text-slate-400 mt-0.5">
              Voice-First HVAC Job & Warranty Logger
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenInventory}
            className="relative flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-100 hover:border-amber-400/60 transition-colors"
            aria-label="Open Van Stock and Warranty Queue"
          >
            <Package className="h-4 w-4 text-amber-400" />
            <span className="hidden sm:inline">Van & Claims</span>
            {(warrantyCount > 0 || inventoryLowCount > 0) && (
              <span className="ml-0.5 rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                {warrantyCount > 0 ? warrantyCount : `!${inventoryLowCount}`}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenTelemetry}
            className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-100 hover:border-sky-400/60 transition-colors"
            aria-label="Open Research Telemetry"
          >
            <Activity className="h-4 w-4 text-sky-400" />
            <span className="hidden sm:inline">Telemetry</span>
          </button>
        </div>
      </div>

      {/* Main Outdoor High-Contrast Mic & Phase Card */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/95 p-4 shadow-xl">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div className="relative flex items-center justify-center">
              {isListening && (
                <span className="absolute inset-0 rounded-full bg-amber-400/40 animate-pulse-ring" />
              )}
              <button
                type="button"
                onClick={onToggleMic}
                className={`relative z-10 flex h-16 w-16 items-center justify-center rounded-full border-2 font-bold transition-all active:scale-95 ${
                  isListening
                    ? 'border-amber-300 bg-amber-400 text-slate-950 shadow-lg shadow-amber-400/30'
                    : 'border-slate-600 bg-slate-800 text-slate-100 hover:border-amber-400'
                }`}
                aria-label={isListening ? 'Stop Listening' : 'Start Hands-Free Mic'}
              >
                {isListening ? <Mic className="h-7 w-7" /> : <MicOff className="h-7 w-7" />}
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold tracking-wide ${phaseStyle.badge}`}
                >
                  <Radio className="h-3 w-3" />
                  {phaseStyle.label}
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  {isListening ? 'MIC ACTIVE (en-IN)' : 'STANDBY / PRESETS'}
                </span>
              </div>
              <p className="text-xs text-slate-300">
                {isListening
                  ? 'Speak Tanglish, Hinglish, or English—hands-free.'
                  : 'Tap Mic for Bluetooth neckband voice, or run a preset below.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onResetTurn}
            title="New Job Card"
            className="rounded-xl border border-slate-700 bg-slate-800/80 p-2.5 text-slate-300 hover:text-white hover:border-slate-500 transition-colors"
            aria-label="Reset current job card"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>

        {micNotice && (
          <div className="mt-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            {micNotice}
          </div>
        )}

        {/* Module 1 & 3: Streaming Transcript (Stable vs Unstable) + Dynamic Endpointing */}
        <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/90 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Incremental Buffer (K=2)
            </span>
            <div className="flex items-center gap-2 text-[11px] font-mono">
              <span className="text-slate-400">
                Edit Overhead: <strong className="text-amber-300">{bufferSnapshot.editOverhead}</strong>
              </span>
              <span
                className={`rounded-md px-1.5 py-0.5 font-semibold ${
                  endpointing.status === 'COMPLETE_SLOT_PHRASE'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : endpointing.status === 'INCOMPLETE_CUE'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-slate-800 text-slate-300'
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
                <span className="font-semibold text-white">{bufferSnapshot.stableText}</span>
                {bufferSnapshot.stableText && bufferSnapshot.unstableTail ? ' ' : ''}
                {bufferSnapshot.unstableTail && (
                  <span className="italic text-slate-400/75 underline decoration-dotted decoration-slate-600">
                    {bufferSnapshot.unstableTail}
                  </span>
                )}
              </>
            ) : (
              <span className="text-slate-500 italic">
                Waiting for speech stream... stable tokens solidify after K=2 matching frames.
              </span>
            )}
          </div>

          {/* Collapsible N-Best Correction Diff Pill (Module 4) */}
          {lastCorrection && lastCorrection.rawTop1 && (
            <div className="mt-2.5 pt-2 border-t border-slate-800/80">
              <button
                type="button"
                onClick={() => setDiffExpanded((v) => !v)}
                className="flex w-full items-center justify-between gap-2 text-left text-xs text-sky-300 hover:text-sky-200"
              >
                <span className="font-semibold truncate">
                  N-Best ICM Correction ({lastCorrection.correctionSource === 'GEMINI_ICM' ? 'Gemini XML' : 'Local ICM'} · Rank #{lastCorrection.selectedRank})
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
                <div className="mt-2 space-y-1.5 rounded-lg bg-slate-900 p-2.5 text-xs">
                  <div>
                    <span className="text-[10px] font-bold uppercase text-rose-400">Raw Top-1 ASR:</span>
                    <p className="font-mono text-slate-300">{lastCorrection.rawTop1}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase text-emerald-400">
                      Corrected (Length-Preserved={String(lastCorrection.lengthPreserved)}):
                    </span>
                    <p className="font-mono text-white">{lastCorrection.correctedText}</p>
                  </div>
                  {lastCorrection.appliedReplacements.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {lastCorrection.appliedReplacements.map((rep, i) => (
                        <span
                          key={`${rep.from}-${i}`}
                          className="rounded bg-sky-500/15 border border-sky-500/30 px-1.5 py-0.5 font-mono text-[11px] text-sky-200"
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

        {/* Module 5: Interruptible TTS Bar */}
        <div
          className={`mt-3 rounded-xl border p-3 transition-colors ${
            isTtsSpeaking
              ? 'border-amber-400/70 bg-amber-500/10'
              : responsePlan.status === 'INTERRUPTED'
                ? 'border-rose-500/50 bg-rose-500/10'
                : 'border-slate-800 bg-slate-950/70'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <Volume2
                className={`h-4 w-4 shrink-0 ${
                  isTtsSpeaking
                    ? 'text-amber-400 animate-pulse'
                    : responsePlan.status === 'INTERRUPTED'
                      ? 'text-rose-400'
                      : 'text-slate-400'
                }`}
              />
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  TTS Response Plan · {responsePlan.status}
                </span>
                <p className="text-xs font-medium text-slate-100 truncate sm:whitespace-normal">
                  {responsePlan.text || 'Ready for voice log.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onSimulateBargeIn}
              className="flex items-center gap-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 active:scale-95 px-3 py-1.5 text-xs font-bold text-white shadow transition-all shrink-0"
            >
              <Zap className="h-3.5 w-3.5" />
              Simulate Barge-In Interrupt
            </button>
          </div>
        </div>

        {/* Quick Text/Voice Command Injection Input for noisy testing */}
        <form onSubmit={handleManualSubmit} className="mt-3 flex gap-2">
          <input
            type="text"
            value={manualText}
            onChange={(e) => setManualText(e.target.value)}
            placeholder='Speak or type test phrase (e.g. "Change gas to 120 PSI" or "Confirm")'
            className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
          />
          <button
            type="submit"
            className="flex items-center gap-1 rounded-xl bg-slate-800 border border-slate-600 hover:border-amber-400 px-3 py-2 text-xs font-bold text-white transition-colors"
          >
            <Send className="h-3.5 w-3.5 text-amber-400" />
            Send
          </button>
        </form>
      </div>
    </header>
  );
};
