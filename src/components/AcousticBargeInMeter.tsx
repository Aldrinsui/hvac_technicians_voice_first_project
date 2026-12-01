import React, { useMemo, useState } from 'react';
import { Gauge, Mic, ShieldAlert, ShieldCheck, Waves } from 'lucide-react';
import type { BargeInDecision } from '../types/dialogue';
import { BARGE_IN_THRESHOLD } from '../voice/bargeInClassifier';
import type { DspTelemetrySnapshot } from '../voice/audioWorkletDsp';

interface AcousticBargeInMeterProps {
  decision: BargeInDecision;
  suppressedNoiseCount: number;
  validBargeInCount: number;
  dspTelemetry?: DspTelemetrySnapshot;
  isCalibratingSite?: boolean;
  onInjectCompressorNoise: () => void;
  onTestVocalSpeech?: () => void;
  onCalibrateSiteNoise?: () => void;
}

const BAND_LABELS = [
  '60Hz', '90Hz', '120Hz', '160Hz', '200Hz', '240Hz',
  '350Hz', '480Hz', '620Hz', '780Hz', '950Hz', '1.2k',
  '1.5k', '1.8k', '2.1k', '2.4k', '2.8k', '3.2k',
];

const AcousticBargeInMeterInner: React.FC<AcousticBargeInMeterProps> = ({
  decision,
  suppressedNoiseCount,
  validBargeInCount,
  dspTelemetry,
  isCalibratingSite = false,
  onInjectCompressorNoise,
  onTestVocalSpeech,
  onCalibrateSiteNoise,
}) => {
  const [hoveredBandIdx, setHoveredBandIdx] = useState<number | null>(null);

  const vocalPct = Math.min(100, Math.round(decision.features.vocalBandEnergy * 180));
  const compPct = Math.min(100, Math.round(decision.features.compressorBandEnergy * 150));
  const scorePct = Math.min(100, Math.round(decision.bargeInScore * 100));
  const thresholdPct = Math.round(BARGE_IN_THRESHOLD * 100);

  // Synthesize deterministic 18-bar visual spectral profile from live acoustic features
  const spectrumBars = useMemo(() => {
    const comp = decision.features.compressorBandEnergy;
    const vocal = decision.features.vocalBandEnergy;
    const flux = decision.features.spectralFlux;

    return BAND_LABELS.map((label, idx) => {
      const isCompressorBand = idx < 6;
      if (isCompressorBand) {
        const shape = Math.sin(((idx + 1) / 7) * Math.PI) * 0.7 + 0.3;
        const heightPct = Math.min(100, Math.max(6, Math.round(comp * 165 * shape)));
        return { label, zone: 'COMPRESSOR' as const, heightPct };
      }
      const vIdx = idx - 6;
      // Formant peaks around F1 (~480-780Hz) and F2 (~1.5k-2.4k)
      const f1 = vIdx >= 1 && vIdx <= 3 ? 1.0 : 0.55;
      const f2 = vIdx >= 6 && vIdx <= 9 ? 0.88 : 0.48;
      const modulation = 0.82 + (flux * 0.25) * ((vIdx % 2 === 0) ? 1 : -0.4);
      const heightPct = Math.min(
        100,
        Math.max(6, Math.round(vocal * 185 * Math.max(f1, f2) * modulation))
      );
      return { label, zone: 'VOCAL' as const, heightPct };
    });
  }, [
    decision.features.compressorBandEnergy,
    decision.features.vocalBandEnergy,
    decision.features.spectralFlux,
  ]);

  const hoveredBand = hoveredBandIdx !== null ? spectrumBars[hoveredBandIdx] : null;

  return (
    <section className="workbench-surface rounded-xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <Waves className="h-4 w-4 text-steel" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
            Contextual Acoustic Barge-In Classifier (Bekal et al., 2022)
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold ${
              decision.isIntentionalBargeIn
                ? 'border-sage/35 bg-sage-soft text-sage'
                : 'border-paper-border bg-paper-well text-ink-muted'
            }`}
          >
            {decision.isIntentionalBargeIn ? (
              <ShieldCheck className="h-3 w-3" />
            ) : (
              <ShieldAlert className="h-3 w-3 text-ochre" />
            )}
            {decision.isIntentionalBargeIn ? 'INTENTIONAL SPEECH' : 'NOISE GUARD ACTIVE'}
          </span>

          {onTestVocalSpeech && (
            <button
              type="button"
              onClick={onTestVocalSpeech}
              className="inline-flex items-center gap-1 rounded-lg border border-steel/35 bg-steel-soft hover:bg-steel/15 px-2.5 py-1 text-[11px] font-bold text-steel transition-colors active:scale-95"
            >
              <Mic className="h-3 w-3" />
              Test Vocal Frame
            </button>
          )}

          <button
            type="button"
            onClick={onInjectCompressorNoise}
            title="Test Compressor Spike (Shortcut: N)"
            className="inline-flex items-center gap-1 rounded-lg border border-ochre/40 bg-ochre-soft hover:bg-ochre/15 px-2.5 py-1 text-[11px] font-bold text-ochre transition-colors active:scale-95"
          >
            Test Compressor Spike
            <kbd className="hidden lg:inline-block rounded border border-ochre/30 bg-paper-card px-1 font-mono text-[9px]">
              N
            </kbd>
          </button>

          {onCalibrateSiteNoise && (
            <button
              type="button"
              disabled={isCalibratingSite}
              onClick={onCalibrateSiteNoise}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors active:scale-95 ${
                isCalibratingSite
                  ? 'border-copper bg-copper text-[#FCFBF8]'
                  : 'border-paper-border bg-paper-card hover:border-steel text-ink'
              }`}
              aria-label="Calibrate Site Noise Floor"
            >
              <Gauge className="h-3 w-3" />
              {isCalibratingSite ? 'Calibrating...' : 'Calibrate Site Noise'}
            </button>
          )}
        </div>
      </div>

      {/* AudioWorklet NLMS AEC + RNNoise DSP Status Strip */}
      {dspTelemetry && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-paper-border bg-paper-well/60 px-3 py-1.5 font-mono text-[10px] text-ink-muted">
          <span>
            DSP:{' '}
            <strong className={dspTelemetry.workletActive ? 'text-sage' : 'text-ink'}>
              {dspTelemetry.workletActive ? 'AudioWorklet NLMS + RNNoise' : 'Analyser Standby'}
            </strong>
          </span>
          <div className="flex flex-wrap items-center gap-2.5">
            <span>
              ERLE: <strong className="text-steel">{dspTelemetry.echoCancellationErleDb.toFixed(1)} dB</strong>
            </span>
            <span>
              Floor: <strong className="text-copper">{dspTelemetry.noiseFloorRms.toFixed(3)}</strong>
            </span>
            {dspTelemetry.siteCalibration && (
              <span className="rounded border border-sage/35 bg-sage-soft px-1.5 py-0.5 font-bold text-sage">
                Site Calibrated ({dspTelemetry.siteCalibration.compressorFloor.toFixed(2)})
              </span>
            )}
          </div>
        </div>
      )}

      {/* Interactive 18-Band Frequency Spectrum Analyzer */}
      <div className="workbench-well rounded-lg p-3 mb-3">
        <div className="flex items-center justify-between text-[10px] font-mono text-ink-muted mb-2">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-ochre" />
              50–250 Hz Compressor
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-steel" />
              300–3400 Hz Vocal Formants
            </span>
          </div>
          <span className="text-ink font-semibold">
            {hoveredBand
              ? `${hoveredBand.label} (${hoveredBand.zone}): ${hoveredBand.heightPct}%`
              : 'Hover bars to inspect Hz'}
          </span>
        </div>

        <div
          className="flex h-16 items-end gap-1 rounded-md border border-paper-border/80 bg-paper-card px-2 pt-2 pb-1"
          onMouseLeave={() => setHoveredBandIdx(null)}
        >
          {spectrumBars.map((bar, idx) => (
            <div
              key={bar.label}
              onMouseEnter={() => setHoveredBandIdx(idx)}
              className={`group relative flex h-full flex-1 items-end cursor-crosshair ${
                idx === 6 ? 'ml-1.5 pl-1.5 border-l border-dashed border-paper-border' : ''
              }`}
              title={`${bar.label} · ${bar.heightPct}%`}
            >
              <div
                className={`w-full rounded-t-sm transition-all duration-150 ${
                  bar.zone === 'COMPRESSOR'
                    ? hoveredBandIdx === idx
                      ? 'bg-ochre'
                      : 'bg-ochre/75'
                    : hoveredBandIdx === idx
                      ? 'bg-steel'
                      : 'bg-steel/80'
                }`}
                style={{ height: `${bar.heightPct}%` }}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Dual Spectral Band Summary Bars */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-3">
        <div className="rounded-lg border border-paper-border bg-paper-card p-2.5">
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="font-semibold text-steel">Vocal Formants (300–3400 Hz)</span>
            <span className="font-mono font-semibold text-ink">
              {decision.features.vocalBandEnergy.toFixed(3)}
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-paper-well overflow-hidden">
            <div
              className="h-full rounded-full bg-steel transition-all duration-150"
              style={{ width: `${vocalPct}%` }}
            />
          </div>
        </div>

        <div className="rounded-lg border border-paper-border bg-paper-card p-2.5">
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="font-semibold text-ochre">Compressor Hum (50–250 Hz)</span>
            <span className="font-mono font-semibold text-ink">
              {decision.features.compressorBandEnergy.toFixed(3)}
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-paper-well overflow-hidden">
            <div
              className="h-full rounded-full bg-ochre transition-all duration-150"
              style={{ width: `${compPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Composite Barge-In Score Meter with 0.72 Threshold Marker */}
      <div className="rounded-lg border border-paper-border bg-paper-card p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] mb-1.5">
          <div className="flex flex-wrap items-center gap-3 font-mono">
            <span>
              bargeInScore:{' '}
              <strong
                className={decision.isIntentionalBargeIn ? 'text-sage' : 'text-ochre'}
              >
                {decision.bargeInScore.toFixed(2)}
              </strong>{' '}
              <span className="text-ink-subtle">/ {BARGE_IN_THRESHOLD.toFixed(2)} gate</span>
            </span>
            <span className="text-ink-muted">
              Ratio: <strong className="text-ink">{decision.features.vocalToNoiseRatio.toFixed(2)}</strong>
            </span>
            <span className="text-ink-muted">
              Flux: <strong className="text-ink">{decision.features.spectralFlux.toFixed(2)}</strong>
            </span>
          </div>

          <div className="flex items-center gap-2 font-mono text-[11px]">
            <span className="font-semibold text-ochre">Suppressed: {suppressedNoiseCount}</span>
            <span className="text-paper-border">|</span>
            <span className="font-semibold text-sage">Valid Barge-Ins: {validBargeInCount}</span>
          </div>
        </div>

        <div className="relative h-2.5 w-full rounded-full bg-paper-well overflow-visible">
          <div
            className={`h-full rounded-full transition-all duration-150 ${
              decision.isIntentionalBargeIn ? 'bg-sage' : 'bg-ochre/85'
            }`}
            style={{ width: `${scorePct}%` }}
          />
          {/* 0.72 Threshold Line */}
          <div
            className="absolute -top-1 -bottom-1 w-0.5 bg-ink"
            style={{ left: `${thresholdPct}%` }}
            title={`Intentional Barge-In Threshold (${BARGE_IN_THRESHOLD})`}
          />
        </div>

        <p className="mt-1.5 text-[11px] text-ink-muted truncate" title={decision.reason}>
          {decision.reason}
        </p>
      </div>
    </section>
  );
};

export const AcousticBargeInMeter = React.memo(AcousticBargeInMeterInner);
