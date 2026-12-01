import type {
  CompletedJobCard,
  CustomLexiconEntry,
  OfflineSyncRecord,
  StableJobCardState,
  TelemetryEvent,
  TelemetryState,
  VanInventoryItem,
  WarrantyClaim,
} from '../types/dialogue';
import {
  clearOfflineSyncQueue,
  enqueueSyncRecordsSync,
  idbReadKv,
  idbWriteKv,
} from './offlineSyncDb';

const STORAGE_KEYS = {
  INVENTORY: 'vayulog_van_inventory_v1',
  WARRANTY: 'vayulog_warranty_queue_v1',
  JOB_CARDS: 'vayulog_completed_jobs_v1',
  TELEMETRY: 'vayulog_research_telemetry_v1',
  LEXICON: 'vayulog_custom_lexicon_v1',
} as const;

export const DEFAULT_VAN_INVENTORY: VanInventoryItem[] = [
  {
    id: 'inv-cap',
    name: 'Outdoor Capacitor (45+5 MFD)',
    sku: 'CAP-4505-HV',
    aliases: ['outdoor capacitor', 'capacitor'],
    quantity: 6,
    minThreshold: 2,
    unitCostInr: 420,
  },
  {
    id: 'inv-pcb',
    name: 'Inverter PCB Relay (30A)',
    sku: 'PCB-RLY-30A',
    aliases: ['pcb relay', 'inverter pcb', 'relay'],
    quantity: 4,
    minThreshold: 2,
    unitCostInr: 680,
  },
  {
    id: 'inv-r32',
    name: 'R32 Refrigerant Top-Up (Units)',
    sku: 'GAS-R32-CYL',
    aliases: ['r32'],
    quantity: 8,
    minThreshold: 2,
    unitCostInr: 550,
  },
  {
    id: 'inv-r410a',
    name: 'R410A Refrigerant Top-Up (Units)',
    sku: 'GAS-R410A-CYL',
    aliases: ['r410a'],
    quantity: 5,
    minThreshold: 2,
    unitCostInr: 650,
  },
  {
    id: 'inv-fan',
    name: 'Outdoor Fan Motor (Universal)',
    sku: 'MTR-FAN-OUT',
    aliases: ['outdoor fan motor', 'fan motor'],
    quantity: 2,
    minThreshold: 1,
    unitCostInr: 1450,
  },
  {
    id: 'inv-valve',
    name: 'Brass Service Flare Valve',
    sku: 'VLV-FLR-14',
    aliases: ['service valve', 'valve'],
    quantity: 8,
    minThreshold: 3,
    unitCostInr: 180,
  },
];

export function createDefaultTelemetryState(): TelemetryState {
  return {
    totalSessions: 0,
    completedTasks: 0,
    taskCompletionRate: 0,
    lastSlotF1: null,
    averageSlotF1: null,
    f1History: [],
    bargeInLatenciesMs: [],
    lastBargeInLatencyMs: null,
    suppressedNoiseEvents: 0,
    validBargeIns: 0,
    editOverheadCount: 0,
    lastAsrDiff: null,
    recentEvents: [],
  };
}

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson<T>(key: string, value: T): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private mode failures
  }
  void idbWriteKv(key, value);
}

export async function hydrateStoresFromIndexedDb(): Promise<{
  inventory: VanInventoryItem[] | null;
  warrantyQueue: WarrantyClaim[] | null;
  completedJobs: CompletedJobCard[] | null;
  telemetry: TelemetryState | null;
  customLexicon: CustomLexiconEntry[] | null;
}> {
  const [inventory, warrantyQueue, completedJobs, telemetry, customLexicon] = await Promise.all([
    idbReadKv<VanInventoryItem[]>(STORAGE_KEYS.INVENTORY),
    idbReadKv<WarrantyClaim[]>(STORAGE_KEYS.WARRANTY),
    idbReadKv<CompletedJobCard[]>(STORAGE_KEYS.JOB_CARDS),
    idbReadKv<TelemetryState>(STORAGE_KEYS.TELEMETRY),
    idbReadKv<CustomLexiconEntry[]>(STORAGE_KEYS.LEXICON),
  ]);
  return { inventory, warrantyQueue, completedJobs, telemetry, customLexicon };
}

export function loadInventory(): VanInventoryItem[] {
  return safeReadJson<VanInventoryItem[]>(STORAGE_KEYS.INVENTORY, DEFAULT_VAN_INVENTORY);
}

export function saveInventory(items: VanInventoryItem[]): void {
  safeWriteJson(STORAGE_KEYS.INVENTORY, items);
}

export function loadWarrantyQueue(): WarrantyClaim[] {
  return safeReadJson<WarrantyClaim[]>(STORAGE_KEYS.WARRANTY, []);
}

export function saveWarrantyQueue(claims: WarrantyClaim[]): void {
  safeWriteJson(STORAGE_KEYS.WARRANTY, claims);
}

export function loadCompletedJobs(): CompletedJobCard[] {
  return safeReadJson<CompletedJobCard[]>(STORAGE_KEYS.JOB_CARDS, []);
}

export function saveCompletedJobs(jobs: CompletedJobCard[]): void {
  safeWriteJson(STORAGE_KEYS.JOB_CARDS, jobs);
}

export function loadTelemetry(): TelemetryState {
  return safeReadJson<TelemetryState>(STORAGE_KEYS.TELEMETRY, createDefaultTelemetryState());
}

export function saveTelemetry(telemetry: TelemetryState): void {
  safeWriteJson(STORAGE_KEYS.TELEMETRY, telemetry);
}

export function loadCustomLexicon(): CustomLexiconEntry[] {
  return safeReadJson<CustomLexiconEntry[]>(STORAGE_KEYS.LEXICON, []);
}

export function saveCustomLexicon(entries: CustomLexiconEntry[]): void {
  safeWriteJson(STORAGE_KEYS.LEXICON, entries);
}

export function generateWhatsAppReceiptText(jobCard: StableJobCardState, jobId: string): string {
  const dateStr = new Date().toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const unitTitle = [jobCard.brand ?? 'AC', jobCard.tonnage ?? '', jobCard.acType ?? 'Service']
    .filter(Boolean)
    .join(' ');
  const nameplateLine =
    jobCard.modelNumber || jobCard.serialNumber
      ? `Model/Serial: ${[jobCard.modelNumber, jobCard.serialNumber ? `S/N ${jobCard.serialNumber}` : ''].filter(Boolean).join(' · ')}`
      : null;
  const gasLine = jobCard.refrigerant || jobCard.pressurePsi
    ? `${jobCard.refrigerant ?? 'Refrigerant'} @ ${jobCard.pressurePsi ?? '--'} PSI`
    : 'Checked (Normal)';
  const partLine = jobCard.partReplaced ?? 'None';
  const warrantyLine = jobCard.warrantyFlag && jobCard.partReplaced
    ? `Distributor Warranty Claim Queued (${jobCard.brand ?? 'OEM'})`
    : 'Standard Service';
  const amount = jobCard.serviceChargeInr !== null
    ? `₹${jobCard.serviceChargeInr.toLocaleString('en-IN')}`
    : '₹0';

  return [
    `*VayuLog AC Service Receipt*`,
    `Job ID: ${jobId}`,
    `Date: ${dateStr}`,
    `--------------------------------`,
    `Unit: ${unitTitle}`,
    ...(nameplateLine ? [nameplateLine] : []),
    `Gas & Pressure: ${gasLine}`,
    `Part Replaced: ${partLine}`,
    `Warranty: ${warrantyLine}`,
    `--------------------------------`,
    `*Total Paid:* ${amount} (${jobCard.paymentMode ?? 'UPI'})`,
    `Thank you! Save this message for service warranty.`,
  ].join('\n');
}

export function commitJobCardSideEffects(
  jobCard: StableJobCardState,
  currentInventory: VanInventoryItem[],
  currentClaims: WarrantyClaim[],
  currentJobs: CompletedJobCard[]
): {
  nextInventory: VanInventoryItem[];
  nextClaims: WarrantyClaim[];
  nextJobs: CompletedJobCard[];
  deductedItems: string[];
  newClaim: WarrantyClaim | null;
  completedJob: CompletedJobCard;
  syncQueue: OfflineSyncRecord[];
} {
  const jobId = `VL-${Date.now().toString().slice(-6)}`;
  const deductedItems: string[] = [];

  const partLower = (jobCard.partReplaced ?? '').toLowerCase();
  const refLower = (jobCard.refrigerant ?? '').toLowerCase();

  const nextInventory = currentInventory.map((item) => {
    const matchesPart =
      partLower.length > 0 && item.aliases.some((alias) => partLower.includes(alias));
    const matchesGas =
      refLower.length > 0 &&
      jobCard.pressurePsi !== null &&
      item.aliases.some((alias) => refLower.includes(alias));

    if ((matchesPart || matchesGas) && item.quantity > 0) {
      deductedItems.push(item.name);
      return { ...item, quantity: item.quantity - 1 };
    }
    return item;
  });

  let newClaim: WarrantyClaim | null = null;
  const nextClaims = [...currentClaims];
  if (jobCard.warrantyFlag && jobCard.partReplaced) {
    newClaim = {
      id: `WC-${Date.now().toString().slice(-5)}`,
      jobCardId: jobId,
      brand: jobCard.brand ?? 'OEM',
      partReplaced: jobCard.partReplaced,
      acModelInfo:
        [
          jobCard.tonnage,
          jobCard.acType,
          jobCard.modelNumber ? `Model ${jobCard.modelNumber}` : null,
          jobCard.serialNumber ? `S/N ${jobCard.serialNumber}` : null,
        ]
          .filter(Boolean)
          .join(' · ') || 'Split AC',
      claimStatus: 'QUEUED',
      createdAt: Date.now(),
    };
    nextClaims.unshift(newClaim);
  }

  const receiptText = generateWhatsAppReceiptText(jobCard, jobId);
  const completedJob: CompletedJobCard = {
    id: jobId,
    jobCard,
    completedAt: Date.now(),
    receiptText,
  };
  const nextJobs = [completedJob, ...currentJobs];

  saveInventory(nextInventory);
  saveWarrantyQueue(nextClaims);
  saveCompletedJobs(nextJobs);

  const now = Date.now();
  const queuedRecords: OfflineSyncRecord[] = [
    {
      id: `sync_job_${jobId}`,
      kind: 'JOB_COMMIT',
      summary: `Job ${jobId} · ${jobCard.brand ?? 'AC'} ₹${jobCard.serviceChargeInr ?? 0}`,
      payload: completedJob,
      status: 'PENDING',
      createdAt: now,
      syncedAt: null,
      retryCount: 0,
    },
  ];
  if (deductedItems.length > 0) {
    queuedRecords.push({
      id: `sync_stk_${jobId}`,
      kind: 'STOCK_DEDUCT',
      summary: `Stock deducted (${deductedItems.join(', ')})`,
      payload: { jobId, deductedItems },
      status: 'PENDING',
      createdAt: now,
      syncedAt: null,
      retryCount: 0,
    });
  }
  if (newClaim) {
    queuedRecords.push({
      id: `sync_wty_${newClaim.id}`,
      kind: 'WARRANTY_CLAIM',
      summary: `Warranty ${newClaim.id} · ${newClaim.brand} ${newClaim.partReplaced}`,
      payload: newClaim,
      status: 'PENDING',
      createdAt: now,
      syncedAt: null,
      retryCount: 0,
    });
  }
  const syncQueue = enqueueSyncRecordsSync(queuedRecords);

  return {
    nextInventory,
    nextClaims,
    nextJobs,
    deductedItems,
    newClaim,
    completedJob,
    syncQueue,
  };
}

export function appendTelemetryEvent(
  prev: TelemetryState,
  module: string,
  message: string,
  kind: TelemetryEvent['kind'] = 'info'
): TelemetryState {
  const event: TelemetryEvent = {
    id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Date.now(),
    module,
    message,
    kind,
  };
  const next: TelemetryState = {
    ...prev,
    recentEvents: [event, ...prev.recentEvents].slice(0, 30),
  };
  saveTelemetry(next);
  return next;
}

export function resetAllLocalStores(): {
  inventory: VanInventoryItem[];
  claims: WarrantyClaim[];
  jobs: CompletedJobCard[];
  telemetry: TelemetryState;
} {
  const inventory = DEFAULT_VAN_INVENTORY.map((item) => ({ ...item }));
  const claims: WarrantyClaim[] = [];
  const jobs: CompletedJobCard[] = [];
  const telemetry = createDefaultTelemetryState();

  saveInventory(inventory);
  saveWarrantyQueue(claims);
  saveCompletedJobs(jobs);
  saveTelemetry(telemetry);
  void clearOfflineSyncQueue();

  return { inventory, claims, jobs, telemetry };
}
