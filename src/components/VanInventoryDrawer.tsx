import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CloudOff,
  FileCheck2,
  Package,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  X,
} from 'lucide-react';
import type {
  CompletedJobCard,
  OfflineSyncRecord,
  VanInventoryItem,
  WarrantyClaim,
} from '../types/dialogue';

interface VanInventoryDrawerProps {
  open: boolean;
  inventory: VanInventoryItem[];
  warrantyQueue: WarrantyClaim[];
  completedJobs: CompletedJobCard[];
  syncQueue?: OfflineSyncRecord[];
  isOnline?: boolean;
  onClose: () => void;
  onRestockItem: (id: string) => void;
  onSubmitClaim: (id: string) => void;
  onSyncNow?: () => void;
  onResetStores: () => void;
}

export const VanInventoryDrawer: React.FC<VanInventoryDrawerProps> = ({
  open,
  inventory,
  warrantyQueue,
  completedJobs,
  syncQueue = [],
  isOnline = true,
  onClose,
  onRestockItem,
  onSubmitClaim,
  onSyncNow,
  onResetStores,
}) => {
  const [query, setQuery] = useState('');

  const filteredInventory = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return inventory;
    return inventory.filter(
      (item) =>
        item.name.toLowerCase().includes(q) || item.sku.toLowerCase().includes(q)
    );
  }, [inventory, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-ink/30 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Van Inventory and Warranty Queue"
    >
      <div className="h-full w-full max-w-md overflow-y-auto border-l border-paper-border bg-paper p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-paper-border">
          <div className="flex items-center gap-2">
            <Package className="h-5 w-5 text-copper" />
            <h2 className="text-base font-bold text-ink">Van Stock &amp; Warranty Queue</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-paper-well hover:text-ink"
            aria-label="Close Van Inventory Drawer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Van Spare Parts Table */}
        <div className="mt-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
              Live Van Spare-Parts Inventory
            </h3>
          </div>

          <div className="relative mb-2.5">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-ink-subtle" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter parts or SKU..."
              className="w-full rounded-lg border border-paper-border bg-paper-card pl-8 pr-3 py-1.5 text-xs text-ink placeholder:text-ink-subtle focus:border-copper focus:outline-none"
            />
          </div>

          <div className="space-y-2">
            {filteredInventory.map((item) => {
              const isLow = item.quantity <= item.minThreshold;
              return (
                <div
                  key={item.id}
                  className={`flex items-center justify-between gap-2 rounded-lg border p-3 ${
                    isLow
                      ? 'border-ochre/45 bg-ochre-soft/75'
                      : 'border-paper-border bg-paper-card'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs font-bold text-ink truncate">{item.name}</p>
                      {isLow && (
                        <AlertTriangle className="h-3.5 w-3.5 text-ochre shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] font-mono text-ink-muted">
                      {item.sku} · ₹{item.unitCostInr}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`rounded-md border px-2 py-1 font-mono text-xs font-bold ${
                        isLow
                          ? 'border-ochre/40 bg-ochre text-[#FCFBF8]'
                          : 'border-paper-border bg-paper-well text-sage'
                      }`}
                    >
                      {item.quantity} left
                    </span>
                    <button
                      type="button"
                      onClick={() => onRestockItem(item.id)}
                      className="rounded-md border border-paper-border bg-paper-well hover:border-copper px-2 py-1 font-mono text-[11px] font-bold text-ink transition-colors"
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
            <Shield className="h-4 w-4 text-steel" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
              Distributor Warranty Claims ({warrantyQueue.length})
            </h3>
          </div>

          {warrantyQueue.length === 0 ? (
            <p className="rounded-lg border border-paper-border bg-paper-well/60 p-3 text-xs text-ink-subtle">
              No warranty claims queued yet. Commit a job card with a replaced part to auto-queue.
            </p>
          ) : (
            <div className="space-y-2">
              {warrantyQueue.map((claim) => (
                <div
                  key={claim.id}
                  className="workbench-surface rounded-lg p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-steel">
                      {claim.id} · {claim.brand}
                    </span>
                    <span
                      className={`rounded border px-2 py-0.5 text-[10px] font-bold ${
                        claim.claimStatus === 'SUBMITTED'
                          ? 'border-sage/35 bg-sage-soft text-sage'
                          : 'border-ochre/35 bg-ochre-soft text-ochre'
                      }`}
                    >
                      {claim.claimStatus}
                    </span>
                  </div>
                  <p className="mt-1 text-ink font-semibold">
                    {claim.partReplaced} ({claim.acModelInfo})
                  </p>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-[11px] text-ink-subtle">Job {claim.jobCardId}</span>
                    {claim.claimStatus === 'QUEUED' && (
                      <button
                        type="button"
                        onClick={() => onSubmitClaim(claim.id)}
                        className="rounded-md bg-steel hover:bg-steel/90 px-2.5 py-1 text-[11px] font-bold text-[#FCFBF8]"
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
            <FileCheck2 className="h-4 w-4 text-sage" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
              Completed Job Cards ({completedJobs.length})
            </h3>
          </div>
          {completedJobs.length === 0 ? (
            <p className="rounded-lg border border-paper-border bg-paper-well/60 p-3 text-xs text-ink-subtle">
              No completed job cards yet.
            </p>
          ) : (
            <div className="space-y-2">
              {completedJobs.slice(0, 5).map((job) => (
                <div
                  key={job.id}
                  className="workbench-surface rounded-lg p-3 text-xs"
                >
                  <div className="flex justify-between font-bold text-ink">
                    <span>
                      {job.jobCard.brand} {job.jobCard.tonnage ?? ''}
                    </span>
                    <span className="font-mono text-sage">
                      ₹{job.jobCard.serviceChargeInr?.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <p className="text-[11px] text-ink-muted mt-0.5">
                    {job.jobCard.refrigerant} {job.jobCard.pressurePsi} PSI ·{' '}
                    {job.jobCard.partReplaced ?? 'Service'} · {job.jobCard.paymentMode ?? 'UPI'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Offline IndexedDB Sync Queue */}
        <div className="mt-6">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-1.5">
              <CloudOff className="h-4 w-4 text-copper" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                IndexedDB Sync Queue ({syncQueue.length})
              </h3>
            </div>
            {onSyncNow && syncQueue.some((s) => s.status !== 'SYNCED') && (
              <button
                type="button"
                disabled={!isOnline}
                onClick={onSyncNow}
                className="inline-flex items-center gap-1 rounded-md bg-copper hover:bg-copper/90 disabled:opacity-50 px-2.5 py-1 text-[11px] font-bold text-[#FCFBF8]"
              >
                <RefreshCw className="h-3 w-3" />
                {isOnline ? 'Sync Now' : 'Waiting for 4G/5G'}
              </button>
            )}
          </div>
          {syncQueue.length === 0 ? (
            <p className="rounded-lg border border-paper-border bg-paper-well/60 p-3 text-xs text-ink-subtle">
              Sync queue empty. Offline job commits, stock deductions, and warranty claims queue here automatically.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {syncQueue.slice(0, 8).map((rec) => (
                <div
                  key={rec.id}
                  className="workbench-surface flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-[11px]"
                >
                  <div className="min-w-0">
                    <span className="font-mono font-bold text-steel mr-1.5">{rec.kind}</span>
                    <span className="text-ink truncate">{rec.summary}</span>
                  </div>
                  <span
                    className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold shrink-0 ${
                      rec.status === 'SYNCED'
                        ? 'border-sage/35 bg-sage-soft text-sage'
                        : rec.status === 'FAILED'
                          ? 'border-rust/35 bg-rust-soft text-rust'
                          : 'border-ochre/35 bg-ochre-soft text-ochre'
                    }`}
                  >
                    {rec.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onResetStores}
          className="mt-6 flex w-full items-center justify-center gap-1.5 rounded-lg border border-rust/40 bg-rust-soft/75 hover:bg-rust-soft px-3 py-2.5 text-xs font-bold text-rust transition-colors"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Offline IndexedDB &amp; Demo Data
        </button>
      </div>
    </div>
  );
};
