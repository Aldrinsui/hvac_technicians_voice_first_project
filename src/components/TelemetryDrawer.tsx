import React from 'react';
import { Activity, CheckCircle2, X } from 'lucide-react';
import type { TelemetryState } from '../types/dialogue';

interface TelemetryDrawerProps {
  open: boolean;
  telemetry: TelemetryState;
  onClose: () => void;
}

const RESEARCH_MODULES = [
  { id: 'M1', paper: 'Addlesee, Yu, & Eshghi (COLING 2020)', method: 'Incremental Stability Buffer (K=2) & Edit Overhead' },
  { id: 'M2', paper: 'Bekal et al. (Interspeech 2022)', method: 'Contextual Vocal-to-Noise & Spectral Flux Barge-In Gate (>=0.72)' },
  { id: 'M3', paper: 'Skantze (CSL 2020)', method: 'Syntactic TRP Endpointing (750 ms complete vs 2200 ms hold)' },
  { id: 'M4', paper: 'Ma et al. (2023) + Shankar et al. (2024)', method: 'XML N-Best Error Correction + Tanglish/Hinglish ICM' },
  { id: 'M5', paper: 'Dhaval Hemant Shah', method: 'State Decoupling + 4-Phase Barge-In FSM + Conservative Guard' },
  { id: 'M6', paper: 'Qin et al. (2023) + Yang et al. (2025)', method: 'Slot-Filling F1, TCR & Targeted Missing-Slice Recovery' },
];

export const TelemetryDrawer: React.FC<TelemetryDrawerProps> = ({
  open,
  telemetry,
  onClose,
}) => {
  if (!open) return null;

  const avgLatency =
    telemetry.bargeInLatenciesMs.length > 0
      ? Math.round(
          telemetry.bargeInLatenciesMs.reduce((a, b) => a + b, 0) /
            telemetry.bargeInLatenciesMs.length
        )
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Research Evaluation Telemetry"
    >
      <div className="h-full w-full max-w-md overflow-y-auto border-l border-slate-800 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-sky-400" />
            <h2 className="text-base font-extrabold text-white">Research Evaluation Telemetry</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Close Telemetry Drawer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Core KPI Grid */}
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
            <span className="text-[10px] font-bold uppercase text-slate-400">
              Task Completion (TCR)
            </span>
            <p className="mt-1 text-xl font-black text-emerald-400 font-mono">
              {Math.round(telemetry.taskCompletionRate * 100)}%
            </p>
            <p className="text-[11px] text-slate-500">
              {telemetry.completedTasks} / {telemetry.totalSessions} tasks
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
            <span className="text-[10px] font-bold uppercase text-slate-400">
              Slot-Filling F1
            </span>
            <p className="mt-1 text-xl font-black text-sky-400 font-mono">
              {telemetry.averageSlotF1 !== null
                ? telemetry.averageSlotF1.toFixed(2)
                : '--'}
            </p>
            <p className="text-[11px] text-slate-500">
              Last: {telemetry.lastSlotF1 !== null ? telemetry.lastSlotF1.toFixed(2) : '--'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
            <span className="text-[10px] font-bold uppercase text-slate-400">
              Barge-In Latency
            </span>
            <p className="mt-1 text-xl font-black text-amber-400 font-mono">
              {telemetry.lastBargeInLatencyMs !== null
                ? `${telemetry.lastBargeInLatencyMs} ms`
                : '--'}
            </p>
            <p className="text-[11px] text-slate-500">
              Avg: {avgLatency !== null ? `${avgLatency} ms` : '--'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
            <span className="text-[10px] font-bold uppercase text-slate-400">
              Noise vs Barge-In
            </span>
            <p className="mt-1 text-xl font-black text-white font-mono">
              {telemetry.suppressedNoiseEvents} / {telemetry.validBargeIns}
            </p>
            <p className="text-[11px] text-slate-500">
              Edit Overhead: {telemetry.editOverheadCount}
            </p>
          </div>
        </div>

        {/* ASR N-Best Correction Diff */}
        <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950 p-3">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
            Latest ASR N-Best Correction Diff (Ma et al., 2023)
          </h3>
          {telemetry.lastAsrDiff ? (
            <div className="space-y-1.5 text-xs">
              <div>
                <span className="text-rose-400 font-semibold">Raw Top-1: </span>
                <span className="font-mono text-slate-300">{telemetry.lastAsrDiff.rawTop1}</span>
              </div>
              <div>
                <span className="text-emerald-400 font-semibold">Corrected: </span>
                <span className="font-mono text-white">{telemetry.lastAsrDiff.correctedText}</span>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500">Run a voice turn or preset to inspect ASR diff.</p>
          )}
        </div>

        {/* Paper-by-Paper Status */}
        <div className="mt-5">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
            Implemented Paper Architecture (6 / 6 Active)
          </h3>
          <div className="space-y-2">
            {RESEARCH_MODULES.map((mod) => (
              <div
                key={mod.id}
                className="flex items-start gap-2.5 rounded-xl border border-slate-800 bg-slate-950/80 p-2.5"
              >
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-bold text-white">
                    {mod.id}: {mod.paper}
                  </p>
                  <p className="text-[11px] text-slate-400">{mod.method}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Live Telemetry Event Log */}
        <div className="mt-5">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
            Live Pipeline Event Log
          </h3>
          <div className="space-y-1.5 max-h-60 overflow-y-auto">
            {telemetry.recentEvents.length === 0 ? (
              <p className="text-xs text-slate-500">No events logged yet.</p>
            ) : (
              telemetry.recentEvents.map((evt) => (
                <div
                  key={evt.id}
                  className="rounded-lg border border-slate-800/80 bg-slate-950 px-2.5 py-2 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-amber-300">{evt.module}</span>
                    <span className="font-mono text-slate-500">
                      {new Date(evt.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="text-slate-300 mt-0.5">{evt.message}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
