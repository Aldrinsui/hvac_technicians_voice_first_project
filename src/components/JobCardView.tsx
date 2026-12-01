import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Edit3,
  Gauge,
  IndianRupee,
  Minus,
  Plus,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Wind,
  Wrench,
  X,
} from 'lucide-react';
import type { DialoguePhase, SlotName, StableJobCardState } from '../types/dialogue';

interface JobCardViewProps {
  jobCard: StableJobCardState;
  phase: DialoguePhase;
  needsDisambiguation: boolean;
  onConfirmAndSend: () => void;
  onCancelBill: () => void;
  onPatchSlot?: (utterance: string) => void;
  onOpenNameplateOcr?: () => void;
}

type EditorSlotKey =
  | 'unit'
  | 'refrigerant'
  | 'part'
  | 'charge'
  | 'payment'
  | 'warranty';

const BRAND_OPTIONS = ['LG', 'Voltas', 'Daikin', 'Blue Star', 'Carrier', 'Hitachi'];
const TONNAGE_OPTIONS = ['1.0 Ton', '1.5 Ton', '2.0 Ton'];
const REFRIGERANT_OPTIONS = ['R32', 'R410A', 'R22'];
const PART_OPTIONS = ['Outdoor Capacitor', 'PCB Relay', 'Fan Motor', 'Copper Coil', 'Compressor'];
const CHARGE_OPTIONS = [800, 1200, 1500, 1800, 2200, 2500];
const PAYMENT_OPTIONS = ['UPI', 'Cash', 'Card'];

function ConfidencePill({ value }: { value: number }) {
  if (!value || value <= 0) {
    return (
      <span className="rounded border border-paper-border bg-paper-well px-1.5 py-0.5 font-mono text-[10px] text-ink-subtle">
        --
      </span>
    );
  }
  const pct = Math.round(value * 100);
  const style =
    value >= 0.85
      ? 'border-sage/35 bg-sage-soft text-sage'
      : value >= 0.75
        ? 'border-ochre/35 bg-ochre-soft text-ochre'
        : 'border-rust/35 bg-rust-soft text-rust';

  return (
    <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${style}`}>
      {pct}%
    </span>
  );
}

const JobCardViewInner: React.FC<JobCardViewProps> = ({
  jobCard,
  phase,
  needsDisambiguation,
  onConfirmAndSend,
  onCancelBill,
  onPatchSlot,
  onOpenNameplateOcr,
}) => {
  const [activeEditor, setActiveEditor] = useState<EditorSlotKey | null>(null);
  const [draftBrand, setDraftBrand] = useState(jobCard.brand ?? 'LG');
  const [draftTonnage, setDraftTonnage] = useState(jobCard.tonnage ?? '1.5 Ton');
  const [draftGas, setDraftGas] = useState(jobCard.refrigerant ?? 'R32');
  const [draftPsi, setDraftPsi] = useState<number>(jobCard.pressurePsi ?? 115);
  const [draftCharge, setDraftCharge] = useState<string>(
    jobCard.serviceChargeInr !== null ? String(jobCard.serviceChargeInr) : '1800'
  );

  useEffect(() => {
    if (jobCard.brand) setDraftBrand(jobCard.brand);
    if (jobCard.tonnage) setDraftTonnage(jobCard.tonnage);
    if (jobCard.refrigerant) setDraftGas(jobCard.refrigerant);
    if (jobCard.pressurePsi !== null) setDraftPsi(jobCard.pressurePsi);
    if (jobCard.serviceChargeInr !== null) setDraftCharge(String(jobCard.serviceChargeInr));
  }, [
    jobCard.brand,
    jobCard.tonnage,
    jobCard.refrigerant,
    jobCard.pressurePsi,
    jobCard.serviceChargeInr,
  ]);

  const isPatched = (keys: SlotName[]) =>
    keys.some((k) => jobCard.lastPatchedSlots.includes(k));

  const requiredCount = [
    jobCard.brand !== null,
    jobCard.pressurePsi !== null,
    jobCard.serviceChargeInr !== null,
  ].filter(Boolean).length;

  const cards: Array<{
    key: EditorSlotKey;
    title: string;
    icon: typeof Wind;
    value: string;
    sub: string;
    conf: number;
    patched: boolean;
    filled: boolean;
  }> = [
    {
      key: 'unit',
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
      key: 'refrigerant',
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
      key: 'part',
      title: 'Part Replaced',
      icon: Wrench,
      value: jobCard.partReplaced ?? 'No part logged',
      sub: jobCard.partReplaced ? 'Auto-deducts from van stock' : 'Optional spare part',
      conf: jobCard.confidence.partReplaced || 0,
      patched: isPatched(['partReplaced']),
      filled: Boolean(jobCard.partReplaced),
    },
    {
      key: 'charge',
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
      key: 'payment',
      title: 'Payment Mode',
      icon: Smartphone,
      value: jobCard.paymentMode ?? 'Pending',
      sub: jobCard.paymentMode === 'UPI' ? 'GPay / PhonePe / UPI' : 'Collection channel',
      conf: jobCard.confidence.paymentMode || 0,
      patched: isPatched(['paymentMode']),
      filled: Boolean(jobCard.paymentMode),
    },
    {
      key: 'warranty',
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

  const applyPatch = (utterance: string) => {
    onPatchSlot?.(utterance);
    setActiveEditor(null);
  };

  return (
    <section className="workbench-surface rounded-xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <ClipboardList className="h-4 w-4 text-sage" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
            Stable Job-Card State (Decoupled Store · Shah)
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenNameplateOcr && (
            <button
              type="button"
              onClick={onOpenNameplateOcr}
              title="Scan AC Nameplate Sticker (Shortcut: O)"
              aria-label="Scan AC Nameplate Sticker"
              className="inline-flex items-center gap-1 rounded-md border border-steel/35 bg-steel-soft hover:bg-steel/15 px-2 py-0.5 text-[11px] font-bold text-steel transition-colors"
            >
              <ScanLine className="h-3 w-3" />
              Scan Sticker
              <kbd className="hidden lg:inline-block rounded border border-steel/25 bg-paper-card px-1 font-mono text-[9px]">
                O
              </kbd>
            </button>
          )}
          <span className="rounded-md border border-paper-border bg-paper-well px-2 py-0.5 font-mono text-[10px] font-semibold text-ink-muted">
            Required: {requiredCount}/3
          </span>
          {jobCard.lastPatchedSlots.length > 0 && (
            <span className="rounded-md border border-copper/35 bg-copper-soft px-2 py-0.5 font-mono text-[10px] font-bold text-copper">
              Patched: {jobCard.lastPatchedSlots.join(', ')}
            </span>
          )}
        </div>
      </div>

      {(jobCard.modelNumber || jobCard.serialNumber) && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-steel/30 bg-steel-soft/50 px-3 py-1.5 font-mono text-[11px] text-ink">
          <ScanLine className="h-3.5 w-3.5 text-steel shrink-0" />
          {jobCard.modelNumber && (
            <span>
              Model: <strong className="text-steel">{jobCard.modelNumber}</strong>
            </span>
          )}
          {jobCard.serialNumber && (
            <span>
              S/N: <strong className="text-copper">{jobCard.serialNumber}</strong>
            </span>
          )}
        </div>
      )}

      {/* Required readiness progress bar */}
      <div className="mb-3 h-1.5 w-full rounded-full bg-paper-well overflow-hidden">
        <div
          className={`h-full transition-all duration-300 ${
            requiredCount === 3 ? 'bg-sage' : 'bg-copper'
          }`}
          style={{ width: `${Math.round((requiredCount / 3) * 100)}%` }}
        />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {cards.map((card) => {
          const Icon = card.icon;
          const isEditing = activeEditor === card.key;
          return (
            <button
              key={`${card.title}-${card.patched ? jobCard.updatedAt : 'static'}`}
              type="button"
              onClick={() =>
                onPatchSlot && setActiveEditor(isEditing ? null : card.key)
              }
              className={`group text-left rounded-lg border p-3 transition-all ${
                card.patched
                  ? 'animate-patch-flash border-copper bg-copper-soft/75'
                  : isEditing
                    ? 'border-steel bg-steel-soft/40 ring-1 ring-steel/30'
                    : card.filled
                      ? 'border-paper-border bg-paper-card hover:border-copper/60'
                      : 'border-dashed border-paper-border bg-paper-well/40 hover:border-ink-subtle'
              }`}
            >
              <div className="flex items-center justify-between gap-1 mb-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted min-w-0">
                  <Icon className="h-3.5 w-3.5 text-copper shrink-0" />
                  <span className="truncate">{card.title}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {onPatchSlot && (
                    <Edit3 className="h-3 w-3 text-ink-subtle opacity-0 group-hover:opacity-100 transition-opacity" />
                  )}
                  <ConfidencePill value={card.conf} />
                </div>
              </div>

              <p
                className={`text-sm font-bold leading-snug ${
                  card.filled ? 'text-ink' : 'text-ink-subtle font-medium'
                }`}
              >
                {card.value}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-muted truncate">{card.sub}</p>
            </button>
          );
        })}
      </div>

      {/* Inline Quick-Patch Slot Editor */}
      {activeEditor && onPatchSlot && (
        <div className="mt-3 rounded-lg border border-steel/35 bg-steel-soft/35 p-3">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-steel">
              Tap-to-Patch Slot · Routes Through Dialogue Engine
            </span>
            <button
              type="button"
              onClick={() => setActiveEditor(null)}
              className="rounded p-1 text-ink-muted hover:bg-paper-well hover:text-ink"
              aria-label="Close slot editor"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {activeEditor === 'unit' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-1.5">
                {BRAND_OPTIONS.map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setDraftBrand(b)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${
                      draftBrand === b
                        ? 'border-copper bg-copper text-[#FCFBF8]'
                        : 'border-paper-border bg-paper-card text-ink hover:border-copper/60'
                    }`}
                  >
                    {b}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-1.5">
                  {TONNAGE_OPTIONS.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setDraftTonnage(t)}
                      className={`rounded-md border px-2.5 py-1 font-mono text-xs font-semibold ${
                        draftTonnage === t
                          ? 'border-steel bg-steel text-[#FCFBF8]'
                          : 'border-paper-border bg-paper-card text-ink'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => applyPatch(`Change unit to ${draftBrand} ${draftTonnage} split AC`)}
                  className="rounded-md bg-sage px-3 py-1.5 text-xs font-bold text-[#FCFBF8] hover:bg-sage/90"
                >
                  Apply Unit Patch
                </button>
              </div>
            </div>
          )}

          {activeEditor === 'refrigerant' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-1.5">
                  {REFRIGERANT_OPTIONS.map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setDraftGas(g)}
                      className={`rounded-md border px-2.5 py-1 font-mono text-xs font-semibold ${
                        draftGas === g
                          ? 'border-copper bg-copper text-[#FCFBF8]'
                          : 'border-paper-border bg-paper-card text-ink'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDraftPsi((p) => Math.max(40, p - 5))}
                    className="rounded-md border border-paper-border bg-paper-card p-1.5 text-ink hover:bg-paper-well"
                    aria-label="Decrease PSI by 5"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-[4.5rem] text-center font-mono text-xs font-bold text-ink">
                    {draftPsi} PSI
                  </span>
                  <button
                    type="button"
                    onClick={() => setDraftPsi((p) => Math.min(180, p + 5))}
                    className="rounded-md border border-paper-border bg-paper-card p-1.5 text-ink hover:bg-paper-well"
                    aria-label="Increase PSI by 5"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={40}
                  max={180}
                  step={5}
                  value={draftPsi}
                  onChange={(e) => setDraftPsi(Number(e.target.value))}
                  className="flex-1 accent-[#B85627]"
                  aria-label="Manifold PSI Slider"
                />
                <button
                  type="button"
                  onClick={() => applyPatch(`Change ${draftGas} gas to ${draftPsi} PSI`)}
                  className="rounded-md bg-sage px-3 py-1.5 text-xs font-bold text-[#FCFBF8] hover:bg-sage/90 shrink-0"
                >
                  Apply PSI Patch
                </button>
              </div>
            </div>
          )}

          {activeEditor === 'part' && (
            <div className="flex flex-wrap gap-1.5">
              {PART_OPTIONS.map((part) => (
                <button
                  key={part}
                  type="button"
                  onClick={() => applyPatch(`Replaced ${part}`)}
                  className="rounded-md border border-paper-border bg-paper-card hover:border-copper px-2.5 py-1.5 text-xs font-semibold text-ink transition-colors"
                >
                  {part}
                </button>
              ))}
            </div>
          )}

          {activeEditor === 'charge' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-1.5">
                {CHARGE_OPTIONS.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => applyPatch(`Service charge ${amt}`)}
                    className="rounded-md border border-paper-border bg-paper-card hover:border-copper px-2.5 py-1 font-mono text-xs font-semibold text-ink"
                  >
                    ₹{amt.toLocaleString('en-IN')}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={draftCharge}
                  onChange={(e) => setDraftCharge(e.target.value)}
                  className="w-28 rounded-md border border-paper-border bg-paper-card px-2.5 py-1 font-mono text-xs text-ink focus:border-copper focus:outline-none"
                  placeholder="Amount ₹"
                />
                <button
                  type="button"
                  onClick={() =>
                    draftCharge.trim() && applyPatch(`Service charge ${draftCharge.trim()}`)
                  }
                  className="rounded-md bg-sage px-3 py-1.5 text-xs font-bold text-[#FCFBF8] hover:bg-sage/90"
                >
                  Apply ₹ Charge
                </button>
              </div>
            </div>
          )}

          {activeEditor === 'payment' && (
            <div className="flex flex-wrap gap-2">
              {PAYMENT_OPTIONS.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => applyPatch(`Customer paid via ${mode}`)}
                  className="rounded-md border border-paper-border bg-paper-card hover:border-copper px-3 py-1.5 text-xs font-bold text-ink"
                >
                  {mode}
                </button>
              ))}
            </div>
          )}

          {activeEditor === 'warranty' && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-ink-muted">
                Flag part replacement for OEM distributor warranty queue?
              </span>
              <button
                type="button"
                onClick={() => applyPatch('Warranty claim replacement')}
                className="rounded-md bg-sage px-3 py-1.5 text-xs font-bold text-[#FCFBF8]"
              >
                Queue OEM Warranty Claim
              </button>
            </div>
          )}
        </div>
      )}

      {/* Action Controls when Confirmation or Conservative Disambiguation is Active */}
      {canCommit && (
        <div
          className={`mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 ${
            needsDisambiguation
              ? 'border-rust/40 bg-rust-soft/75'
              : 'border-sage/35 bg-sage-soft/75'
          }`}
        >
          <div className="text-xs">
            {needsDisambiguation ? (
              <span className="font-bold text-rust">
                Conservative Guard Active: Confirm explicitly to send ₹
                {jobCard.serviceChargeInr?.toLocaleString('en-IN')} bill or Cancel.
              </span>
            ) : (
              <span className="font-medium text-sage">
                Ready to generate WhatsApp receipt, deduct van stock &amp; queue OEM warranty claim.
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            {needsDisambiguation && (
              <button
                type="button"
                onClick={onCancelBill}
                className="rounded-lg border border-rust/45 bg-paper-card hover:bg-rust-soft px-3 py-2 text-xs font-bold text-rust transition-colors"
              >
                Cancel Bill
              </button>
            )}
            <button
              type="button"
              onClick={onConfirmAndSend}
              title="Confirm & Send Receipt (Shortcut: C)"
              className="flex items-center gap-1.5 rounded-lg bg-sage hover:bg-sage/90 active:scale-95 px-4 py-2 text-xs font-bold text-[#FCFBF8] shadow-sm transition-all"
            >
              <CheckCircle2 className="h-4 w-4" />
              Confirm &amp; Send Receipt
              <kbd className="hidden lg:inline-block rounded bg-black/20 px-1 font-mono text-[9px]">
                C
              </kbd>
            </button>
          </div>
        </div>
      )}
    </section>
  );
};

export const JobCardView = React.memo(JobCardViewInner);
