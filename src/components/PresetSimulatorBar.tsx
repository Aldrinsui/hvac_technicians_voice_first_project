import React from 'react';
import { FlaskConical, Loader2, Play } from 'lucide-react';
import { SIMULATION_PRESETS, type SimulationPreset } from '../data/testPresets';

interface PresetSimulatorBarProps {
  activePresetId: string | null;
  isRunningPreset: boolean;
  needsMissingAmountFollowUp: boolean;
  onRunPreset: (preset: SimulationPreset) => void;
  onCompleteMissingAmount: () => void;
}

const PresetSimulatorBarInner: React.FC<PresetSimulatorBarProps> = ({
  activePresetId,
  isRunningPreset,
  needsMissingAmountFollowUp,
  onRunPreset,
  onCompleteMissingAmount,
}) => {
  return (
    <section className="workbench-surface rounded-xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <FlaskConical className="h-4 w-4 text-copper" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
            Noisy &amp; Code-Mixed Simulation Presets (Ground-Truth Eval)
          </h2>
        </div>

        {needsMissingAmountFollowUp && (
          <button
            type="button"
            onClick={onCompleteMissingAmount}
            className="rounded-lg border border-steel/40 bg-steel hover:bg-steel/90 px-3 py-1 text-xs font-bold text-[#FCFBF8] shadow-sm transition-colors active:scale-95"
          >
            + Speak Missing Slice: &ldquo;2200 Cash&rdquo;
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {SIMULATION_PRESETS.map((preset) => {
          const isActive = activePresetId === preset.id;
          const isRunningThis = isRunningPreset && isActive;
          return (
            <button
              key={preset.id}
              type="button"
              disabled={isRunningPreset}
              onClick={() => onRunPreset(preset)}
              className={`group flex flex-col justify-between rounded-lg border p-3 text-left transition-all active:scale-[0.99] disabled:opacity-65 ${
                isActive
                  ? 'border-copper bg-copper-soft/75'
                  : 'border-paper-border bg-paper-card hover:border-copper/60 hover:bg-paper-well/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2 w-full mb-1">
                <span className="text-xs font-bold text-ink group-hover:text-copper transition-colors">
                  {preset.title}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] font-bold ${
                    isActive
                      ? 'border-copper/40 bg-copper text-[#FCFBF8]'
                      : 'border-paper-border bg-paper-well text-copper'
                  }`}
                >
                  {isRunningThis ? (
                    <Loader2 className="h-2.5 w-2.5 animate-spin" />
                  ) : (
                    <Play className="h-2.5 w-2.5" />
                  )}
                  {preset.badge}
                </span>
              </div>
              <p className="text-[11px] text-ink-muted leading-snug">{preset.description}</p>
            </button>
          );
        })}
      </div>
    </section>
  );
};

export const PresetSimulatorBar = React.memo(PresetSimulatorBarInner);
