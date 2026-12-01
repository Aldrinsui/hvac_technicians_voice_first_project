import React, { useMemo, useState } from 'react';
import { Activity, CheckCircle2, X } from 'lucide-react';
import type { TelemetryEvent, TelemetryState } from '../types/dialogue';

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

type LogFilter = 'ALL' | TelemetryEvent['kind'];

export const TelemetryDrawer: React.FC<TelemetryDrawerProps> = ({
  open,
  telemetry,
  onClose,
}) => {
  const [filter, setFilter] = useState<LogFilter>('ALL');

  const avgLatency =
    telemetry.bargeInLatenciesMs.length > 0
      ? Math.round(
          telemetry.bargeInLatenciesMs.reduce((a, b) => a + b, 0) /
            telemetry.bargeInLatenciesMs.length
        )
      : null;

  const filteredEvents = useMemo(() => {
    if (filter === 'ALL') return telemetry.recentEvents;
    return telemetry.recentEvents.filter((e) => e.kind === filter);
  }, [filter, telemetry.recentEvents]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-ink/30 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Research Evaluation Telemetry"
    >
      <div className="h-full w-full max-w-md overflow-y-auto border-l border-paper-border bg-paper p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-paper-border">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-steel" />
            <h2 className="text-base font-bold text-ink">Research Evaluation Telemetry</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-paper-well hover:text-ink"
            aria-label="Close Telemetry Drawer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Core KPI Grid */}
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <div className="workbench-surface rounded-lg p-3">
            <span className="text-[10px] font-bold uppercase text-ink-muted">
              Task Completion (TCR)
            </span>
            <p className="mt-1 text-xl font-bold text-sage font-mono">
              {Math.round(telemetry.taskCompletionRate * 100)}%
            </p>
            <p className="text-[11px] text-ink-subtle">
              {telemetry.completedTasks} / {telemetry.totalSessions} tasks
            </p>
          </div>

          <div className="workbench-surface rounded-lg p-3">
            <span className="text-[10px] font-bold uppercase text-ink-muted">
              Slot-Filling F1
            </span>
            <p className="mt-1 text-xl font-bold text-steel font-mono">
              {telemetry.averageSlotF1 !== null
                ? telemetry.averageSlotF1.toFixed(2)
                : '--'}
            </p>
            <p className="text-[11px] text-ink-subtle">
              Last: {telemetry.lastSlotF1 !== null ? telemetry.lastSlotF1.toFixed(2) : '--'}
            </p>
          </div>

          <div className="workbench-surface rounded-lg p-3">
            <span className="text-[10px] font-bold uppercase text-ink-muted">
              Barge-In Latency
            </span>
            <p className="mt-1 text-xl font-bold text-copper font-mono">
              {telemetry.lastBargeInLatencyMs !== null
                ? `${telemetry.lastBargeInLatencyMs} ms`
                : '--'}
            </p>
            <p className="text-[11px] text-ink-subtle">
              Avg: {avgLatency !== null ? `${avgLatency} ms` : '--'}
            </p>
          </div>

          <div className="workbench-surface rounded-lg p-3">
            <span className="text-[10px] font-bold uppercase text-ink-muted">
              Noise vs Barge-In
            </span>
            <p className="mt-1 text-xl font-bold text-ink font-mono">
              {telemetry.suppressedNoiseEvents} / {telemetry.validBargeIns}
            </p>
            <p className="text-[11px] text-ink-subtle">
              Edit Overhead: {telemetry.editOverheadCount}
            </p>
          </div>
        </div>

        {/* F1 Run Trend Chart */}
        {telemetry.f1History.length > 0 && (
          <div className="mt-4 workbench-surface rounded-lg p-3">
            <div className="flex items-center justify-between text-[11px] mb-2">
              <span className="font-bold uppercase tracking-wider text-ink-muted">
                Slot-Filling F1 Trend ({telemetry.f1History.length} runs)
              </span>
              <span className="font-mono font-bold text-steel">
                Avg {telemetry.averageSlotF1?.toFixed(2) ?? '--'}
              </span>
            </div>
            <div className="flex h-12 items-end gap-1 rounded border border-paper-border bg-paper-well/60 px-2 py-1.5">
              {telemetry.f1History.map((score, i) => (
                <div
                  key={`f1-${i}`}
                  className="flex-1 rounded-t-sm bg-steel/85"
                  style={{ height: `${Math.max(12, Math.round(score * 100))}%` }}
                  title={`Run ${i + 1}: F1=${score.toFixed(2)}`}
                />
              ))}
            </div>
          </div>
        )}

        {/* ASR N-Best Correction Diff */}
        <div className="mt-4 workbench-surface rounded-lg p-3">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink-muted mb-1.5">
            Latest ASR N-Best Correction Diff (Ma et al., 2023)
          </h3>
          {telemetry.lastAsrDiff ? (
            <div className="space-y-1.5 text-xs">
              <div>
                <span className="text-rust font-semibold">Raw Top-1: </span>
                <span className="font-mono text-ink-muted">{telemetry.lastAsrDiff.rawTop1}</span>
              </div>
              <div>
                <span className="text-sage font-semibold">Corrected: </span>
                <span className="font-mono text-ink font-medium">
                  {telemetry.lastAsrDiff.correctedText}
                </span>
              </div>
            </div>
          ) : (
            <p className="text-xs text-ink-subtle">
              Run a voice turn or preset to inspect ASR diff.
            </p>
          )}
        </div>

        {/* Paper-by-Paper Status */}
        <div className="mt-5">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink-muted mb-2">
            Implemented Paper Architecture (6 / 6 Active)
          </h3>
          <div className="space-y-2">
            {RESEARCH_MODULES.map((mod) => (
              <div
                key={mod.id}
                className="workbench-surface flex items-start gap-2.5 rounded-lg p-2.5"
              >
                <CheckCircle2 className="h-4 w-4 text-sage shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-bold text-ink">
                    {mod.id}: {mod.paper}
                  </p>
                  <p className="text-[11px] text-ink-muted">{mod.method}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Live Telemetry Event Log with Interactive Filter */}
        <div className="mt-5">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
              Live Pipeline Event Log
            </h3>
            <div className="flex gap-1">
              {(
                [
                  { id: 'ALL', label: 'All' },
                  { id: 'barge_in', label: 'Barge-In' },
                  { id: 'noise_suppressed', label: 'Noise' },
                  { id: 'success', label: 'Commit' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                    filter === tab.id
                      ? 'bg-ink text-[#FCFBF8]'
                      : 'bg-paper-well text-ink-muted hover:text-ink'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 max-h-60 overflow-y-auto">
            {filteredEvents.length === 0 ? (
              <p className="text-xs text-ink-subtle">No matching events logged yet.</p>
            ) : (
              filteredEvents.map((evt) => (
                <div
                  key={evt.id}
                  className="rounded-lg border border-paper-border bg-paper-card px-2.5 py-2 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-copper">{evt.module}</span>
                    <span className="font-mono text-ink-subtle">
                      {new Date(evt.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="text-ink-muted mt-0.5">{evt.message}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
