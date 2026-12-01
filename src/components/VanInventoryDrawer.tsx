import React from 'react';
import { AlertTriangle, FileCheck2, Package, RotateCcw, Shield, X } from 'lucide-react';
import type { CompletedJobCard, VanInventoryItem, WarrantyClaim } from '../types/dialogue';

interface VanInventoryDrawerProps {
  open: boolean;
  inventory: VanInventoryItem[];
  warrantyQueue: WarrantyClaim[];
  completedJobs: CompletedJobCard[];
  onClose: () => void;
  onRestockItem: (id: string) => void;
  onSubmitClaim: (id: string) => void;
  onResetStores: () => void;
}

export const VanInventoryDrawer: React.FC<VanInventoryDrawerProps> = ({
  open,
  inventory,
  warrantyQueue,
  completedJobs,
  onClose,
  onRestockItem,
  onSubmitClaim,
  onResetStores,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Van Inventory and Warranty Queue"
    >
      <div className="h-full w-full max-w-md overflow-y-auto border-l border-slate-800 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Package className="h-5 w-5 text-amber-400" />
            <h2 className="text-base font-extrabold text-white">Van Stock & Warranty Queue</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Close Van Inventory Drawer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Van Spare Parts Table */}
        <div className="mt-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
            Live Van Spare-Parts Inventory
          </h3>
          <div className="space-y-2">
            {inventory.map((item) => {
              const isLow = item.quantity <= item.minThreshold;
              return (
                <div
                  key={item.id}
                  className={`flex items-center justify-between gap-2 rounded-xl border p-3 ${
                    isLow
                      ? 'border-amber-500/50 bg-amber-500/10'
                      : 'border-slate-800 bg-slate-950/80'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs font-bold text-white truncate">{item.name}</p>
                      {isLow && (
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] font-mono text-slate-400">
                      {item.sku} · ₹{item.unitCostInr}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`rounded-lg px-2 py-1 font-mono text-xs font-extrabold ${
                        isLow ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-emerald-300'
                      }`}
                    >
                      {item.quantity} left
                    </span>
                    <button
                      type="button"
                      onClick={() => onRestockItem(item.id)}
                      className="rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-2 py-1 text-[11px] font-bold text-slate-200"
                    >
                      +1
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Distributor Warranty Claims Table */}
        <div className="mt-6">
          <div className="flex items-center gap-1.5 mb-2">
            <Shield className="h-4 w-4 text-sky-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Distributor Warranty Claims ({warrantyQueue.length})
            </h3>
          </div>

          {warrantyQueue.length === 0 ? (
            <p className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-500">
              No warranty claims queued yet. Commit a job card with a replaced part to auto-queue.
            </p>
          ) : (
            <div className="space-y-2">
              {warrantyQueue.map((claim) => (
                <div
                  key={claim.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/90 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-sky-300">
                      {claim.id} · {claim.brand}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        claim.claimStatus === 'SUBMITTED'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {claim.claimStatus}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-200 font-semibold">
                    {claim.partReplaced} ({claim.acModelInfo})
                  </p>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-[11px] text-slate-500">Job {claim.jobCardId}</span>
                    {claim.claimStatus === 'QUEUED' && (
                      <button
                        type="button"
                        onClick={() => onSubmitClaim(claim.id)}
                        className="rounded-lg bg-sky-500 hover:bg-sky-400 px-2.5 py-1 text-[11px] font-bold text-slate-950"
                      >
                        Sync to Distributor
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Completed Job Cards */}
        <div className="mt-6">
          <div className="flex items-center gap-1.5 mb-2">
            <FileCheck2 className="h-4 w-4 text-emerald-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Completed Job Cards ({completedJobs.length})
            </h3>
          </div>
          {completedJobs.length === 0 ? (
            <p className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-500">
              No completed job cards yet.
            </p>
          ) : (
            <div className="space-y-2">
              {completedJobs.slice(0, 5).map((job) => (
                <div
                  key={job.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-xs"
                >
                  <div className="flex justify-between font-bold text-white">
                    <span>
                      {job.jobCard.brand} {job.jobCard.tonnage ?? ''}
                    </span>
                    <span className="text-emerald-300">
                      ₹{job.jobCard.serviceChargeInr?.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {job.jobCard.refrigerant} {job.jobCard.pressurePsi} PSI ·{' '}
                    {job.jobCard.partReplaced ?? 'Service'} · {job.jobCard.paymentMode ?? 'UPI'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onResetStores}
          className="mt-6 flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 px-3 py-2.5 text-xs font-bold text-rose-200 transition-colors"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset LocalStorage Demo Data
        </button>
      </div>
    </div>
  );
};
