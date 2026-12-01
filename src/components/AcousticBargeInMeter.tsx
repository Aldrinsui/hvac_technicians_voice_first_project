import React from 'react';
import { ShieldAlert, ShieldCheck, Waves } from 'lucide-react';
import type { BargeInDecision } from '../types/dialogue';
import { BARGE_IN_THRESHOLD } from '../voice/bargeInClassifier';

interface AcousticBargeInMeterProps {
  decision: BargeInDecision;
  suppressedNoiseCount: number;
  validBargeInCount: number;
  onInjectCompressorNoise: () => void;
}

export const AcousticBargeInMeter: React.FC<AcousticBargeInMeterProps> = ({
  decision,
  suppressedNoiseCount,
  validBargeInCount,
  onInjectCompressorNoise,
}) => {
  const vocalPct = Math.min(100, Math.round(decision.features.vocalBandEnergy * 180));
  const compPct = Math.min(100, Math.round(decision.features.compressorBandEnergy * 150));
  const scorePct = Math.min(100, Math.round(decision.bargeInScore * 100));
  const thresholdPct = Math.round(BARGE_IN_THRESHOLD * 100);

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/95 p-4 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <Waves className="h-4 w-4 text-sky-400" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Contextual Acoustic Barge-In Classifier (Bekal et al., 2022)
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
              decision.isIntentionalBargeIn
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/50'
                : 'bg-slate-800 text-slate-300 border border-slate-700'
            }`}
          >
            {decision.isIntentionalBargeIn ? (
              <ShieldCheck className="h-3 w-3" />
            ) : (
              <ShieldAlert className="h-3 w-3 text-amber-400" />
            )}
            {decision.isIntentionalBargeIn ? 'INTENTIONAL SPEECH' : 'NOISE GUARD ACTIVE'}
          </span>

          <button
            type="button"
            onClick={onInjectCompressorNoise}
            className="rounded-lg border border-amber-500/50 bg-amber-500/15 hover:bg-amber-500/25 px-2.5 py-1 text-[11px] font-bold text-amber-200 transition-colors"
          >
            Test Compressor Spike
          </button>
        </div>
      </div>

      {/* Dual Spectral Band Bars */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
        <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-2.5">
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="font-semibold text-sky-300">Vocal Formants (300–3400 Hz)</span>
            <span className="font-mono text-slate-300">
              {decision.features.vocalBandEnergy.toFixed(3)}
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-400 transition-all duration-150"
              style={{ width: `${vocalPct}%` }}
            />
          </div>
        </div>

        <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-2.5">
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="font-semibold text-amber-300">Compressor Hum (50–250 Hz)</span>
            <span className="font-mono text-slate-300">
              {decision.features.compressorBandEnergy.toFixed(3)}
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-500 to-rose-500 transition-all duration-150"
              style={{ width: `${compPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Composite Barge-In Score Meter with 0.72 Threshold Marker */}
      <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] mb-1.5">
          <div className="flex items-center gap-3 font-mono">
            <span>
              bargeInScore:{' '}
              <strong
                className={
                  decision.isIntentionalBargeIn ? 'text-emerald-300' : 'text-amber-300'
                }
              >
                {decision.bargeInScore.toFixed(2)}
              </strong>{' '}
              <span className="text-slate-500">/ {BARGE_IN_THRESHOLD.toFixed(2)} gate</span>
            </span>
            <span className="text-slate-400">
              Ratio: <strong className="text-slate-200">{decision.features.vocalToNoiseRatio.toFixed(2)}</strong>
            </span>
            <span className="text-slate-400">
              Flux: <strong className="text-slate-200">{decision.features.spectralFlux.toFixed(2)}</strong>
            </span>
          </div>

          <div className="flex items-center gap-2 font-mono text-[11px]">
            <span className="text-amber-300">Suppressed: {suppressedNoiseCount}</span>
            <span className="text-slate-600">|</span>
            <span className="text-emerald-300">Valid Barge-Ins: {validBargeInCount}</span>
          </div>
        </div>

        <div className="relative h-3 w-full rounded-full bg-slate-800 overflow-visible">
          <div
            className={`h-full rounded-full transition-all duration-150 ${
              decision.isIntentionalBargeIn
                ? 'bg-emerald-400'
                : 'bg-amber-400/80'
            }`}
            style={{ width: `${scorePct}%` }}
          />
          {/* 0.72 Threshold Line */}
          <div
            className="absolute -top-1 -bottom-1 w-0.5 bg-white shadow"
            style={{ left: `${thresholdPct}%` }}
            title={`Intentional Barge-In Threshold (${BARGE_IN_THRESHOLD})`}
          />
        </div>

        <p className="mt-1.5 text-[11px] text-slate-400 truncate" title={decision.reason}>
          {decision.reason}
        </p>
      </div>
    </section>
  );
};
