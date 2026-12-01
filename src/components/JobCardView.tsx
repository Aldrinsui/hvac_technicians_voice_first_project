import React from 'react';
import {
  CheckCircle2,
  Cpu,
  Gauge,
  IndianRupee,
  ShieldCheck,
  Smartphone,
  Wind,
  Wrench,
} from 'lucide-react';
import type { DialoguePhase, SlotName, StableJobCardState } from '../types/dialogue';

interface JobCardViewProps {
  jobCard: StableJobCardState;
  phase: DialoguePhase;
  needsDisambiguation: boolean;
  onConfirmAndSend: () => void;
  onCancelBill: () => void;
}

function ConfidencePill({ value }: { value: number }) {
  if (!value || value <= 0) {
    return (
      <span className="rounded-md bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
        --
      </span>
    );
  }
  const pct = Math.round(value * 100);
  const style =
    value >= 0.85
      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
      : value >= 0.75
        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
        : 'bg-rose-500/20 text-rose-300 border-rose-500/40';

  return (
    <span className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold ${style}`}>
      {pct}%
    </span>
  );
}

export const JobCardView: React.FC<JobCardViewProps> = ({
  jobCard,
  phase,
  needsDisambiguation,
  onConfirmAndSend,
  onCancelBill,
}) => {
  const isPatched = (keys: SlotName[]) =>
    keys.some((k) => jobCard.lastPatchedSlots.includes(k));

  const cards = [
    {
      title: 'Brand & Tonnage',
      icon: Wind,
      value:
        [jobCard.brand, jobCard.tonnage].filter(Boolean).join(' · ') || 'Waiting for unit...',
      sub: jobCard.acType ?? 'Split / Inverter / Window',
      conf: Math.max(jobCard.confidence.brand || 0, jobCard.confidence.tonnage || 0),
      patched: isPatched(['brand', 'tonnage', 'acType']),
      filled: Boolean(jobCard.brand),
    },
    {
      title: 'Refrigerant & PSI',
      icon: Gauge,
      value:
        jobCard.pressurePsi !== null
          ? `${jobCard.refrigerant ?? 'Gas'} · ${jobCard.pressurePsi} PSI`
          : jobCard.refrigerant ?? 'Waiting for PSI...',
      sub: jobCard.pressurePsi !== null ? 'Manifold reading logged' : 'Required slot',
      conf: Math.max(jobCard.confidence.refrigerant || 0, jobCard.confidence.pressurePsi || 0),
      patched: isPatched(['refrigerant', 'pressurePsi']),
      filled: jobCard.pressurePsi !== null,
    },
    {
      title: 'Part Replaced',
      icon: Wrench,
      value: jobCard.partReplaced ?? 'No part logged',
      sub: jobCard.partReplaced ? 'Auto-deducts from van stock' : 'Optional spare part',
      conf: jobCard.confidence.partReplaced || 0,
      patched: isPatched(['partReplaced']),
      filled: Boolean(jobCard.partReplaced),
    },
    {
      title: 'Service Charge',
      icon: IndianRupee,
      value:
        jobCard.serviceChargeInr !== null
          ? `₹${jobCard.serviceChargeInr.toLocaleString('en-IN')}`
          : 'Waiting for ₹ amount...',
      sub: jobCard.serviceChargeInr !== null ? 'Customer billable amount' : 'Required slot',
      conf: jobCard.confidence.serviceChargeInr || 0,
      patched: isPatched(['serviceChargeInr']),
      filled: jobCard.serviceChargeInr !== null,
    },
    {
      title: 'Payment Mode',
      icon: Smartphone,
      value: jobCard.paymentMode ?? 'Pending',
      sub: jobCard.paymentMode === 'UPI' ? 'GPay / PhonePe / UPI' : 'Collection channel',
      conf: jobCard.confidence.paymentMode || 0,
      patched: isPatched(['paymentMode']),
      filled: Boolean(jobCard.paymentMode),
    },
    {
      title: 'Warranty Status',
      icon: ShieldCheck,
      value: jobCard.warrantyFlag ? 'Claim Queued' : 'Standard Service',
      sub:
        jobCard.warrantyFlag && jobCard.partReplaced
          ? `${jobCard.brand ?? 'OEM'} distributor claim`
          : 'No OEM claim flagged',
      conf: jobCard.confidence.warrantyFlag || 0,
      patched: isPatched(['warrantyFlag']),
      filled: jobCard.warrantyFlag,
    },
  ];

  const canCommit =
    jobCard.brand !== null &&
    jobCard.pressurePsi !== null &&
    jobCard.serviceChargeInr !== null &&
    (phase === 'CONFIRMATION' || phase === 'CONFIGURATION' || phase === 'FINAL_COMMIT');

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/95 p-4 shadow-lg">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-emerald-400" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Stable Job-Card State (Decoupled Store · Shah)
          </h2>
        </div>
        {jobCard.lastPatchedSlots.length > 0 && (
          <span className="rounded-full bg-amber-400/20 border border-amber-400/40 px-2 py-0.5 text-[10px] font-bold text-amber-300">
            Patched: {jobCard.lastPatchedSlots.join(', ')}
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={`${card.title}-${card.patched ? jobCard.updatedAt : 'static'}`}
              className={`rounded-xl border p-3 transition-all ${
                card.patched
                  ? 'animate-patch-flash border-amber-400 bg-amber-500/10'
                  : card.filled
                    ? 'border-slate-700 bg-slate-950/90'
                    : 'border-slate-800/80 bg-slate-950/50'
              }`}
            >
              <div className="flex items-center justify-between gap-1 mb-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                  <Icon className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                  <span className="truncate">{card.title}</span>
                </div>
                <ConfidencePill value={card.conf} />
              </div>

              <p
                className={`text-sm font-bold leading-snug ${
                  card.filled ? 'text-white' : 'text-slate-500 font-medium'
                }`}
              >
                {card.value}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400 truncate">{card.sub}</p>
            </div>
          );
        })}
      </div>

      {/* Action Controls when Confirmation or Conservative Disambiguation is Active */}
      {canCommit && (
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
          <div className="text-xs text-emerald-200">
            {needsDisambiguation ? (
              <span className="font-bold text-rose-300">
                Conservative Guard Active: Confirm explicitly to send ₹
                {jobCard.serviceChargeInr?.toLocaleString('en-IN')} bill or Cancel.
              </span>
            ) : (
              <span>
                Ready to generate WhatsApp receipt, deduct van stock & queue OEM warranty claim.
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            {needsDisambiguation && (
              <button
                type="button"
                onClick={onCancelBill}
                className="rounded-xl border border-rose-500/60 bg-rose-500/20 hover:bg-rose-500/30 px-3 py-2 text-xs font-bold text-rose-200 transition-colors"
              >
                Cancel Bill
              </button>
            )}
            <button
              type="button"
              onClick={onConfirmAndSend}
              className="flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-95 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-lg shadow-emerald-500/20 transition-all"
            >
              <CheckCircle2 className="h-4 w-4" />
              Confirm & Send Receipt
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
