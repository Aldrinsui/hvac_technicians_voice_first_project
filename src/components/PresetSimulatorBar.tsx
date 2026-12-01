import React from 'react';
import { FlaskConical, Play } from 'lucide-react';
import { SIMULATION_PRESETS, type SimulationPreset } from '../data/testPresets';

interface PresetSimulatorBarProps {
  activePresetId: string | null;
  isRunningPreset: boolean;
  needsMissingAmountFollowUp: boolean;
  onRunPreset: (preset: SimulationPreset) => void;
  onCompleteMissingAmount: () => void;
}

export const PresetSimulatorBar: React.FC<PresetSimulatorBarProps> = ({
  activePresetId,
  isRunningPreset,
  needsMissingAmountFollowUp,
  onRunPreset,
  onCompleteMissingAmount,
}) => {
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/95 p-4 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <FlaskConical className="h-4 w-4 text-amber-400" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Noisy & Code-Mixed Simulation Presets (Ground-Truth Eval)
          </h2>
        </div>

        {needsMissingAmountFollowUp && (
          <button
            type="button"
            onClick={onCompleteMissingAmount}
            className="rounded-lg bg-sky-500 hover:bg-sky-400 px-3 py-1 text-xs font-bold text-slate-950 shadow transition-colors"
          >
            + Speak Missing Slice: &ldquo;2200 Cash&rdquo;
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {SIMULATION_PRESETS.map((preset) => {
          const isActive = activePresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              disabled={isRunningPreset}
              onClick={() => onRunPreset(preset)}
              className={`group flex flex-col justify-between rounded-xl border p-3 text-left transition-all active:scale-[0.99] disabled:opacity-60 ${
                isActive
                  ? 'border-amber-400 bg-amber-500/15'
                  : 'border-slate-800 bg-slate-950/80 hover:border-slate-600'
              }`}
            >
              <div className="flex items-center justify-between gap-2 w-full mb-1">
                <span className="text-xs font-extrabold text-white group-hover:text-amber-300">
                  {preset.title}
                </span>
                <span className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                  <Play className="h-2.5 w-2.5" />
                  {preset.badge}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 leading-snug">{preset.description}</p>
            </button>
          );
        })}
      </div>
    </section>
  );
};
