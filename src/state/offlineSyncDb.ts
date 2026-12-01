import type { OfflineSyncRecord } from '../types/dialogue';

const DB_NAME = 'vayulog-offline-db-v1';
const DB_VERSION = 1;
const STORE_KV = 'kv_state';
const STORE_SYNC = 'sync_queue';
const FALLBACK_SYNC_KEY = 'vayulog_offline_sync_queue_v1';

let dbPromise: Promise<IDBDatabase | null> | null = null;

function isIndexedDbAvailable(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
  } catch {
    return false;
  }
}

export function openOfflineDb(): Promise<IDBDatabase | null> {
  if (!isIndexedDbAvailable()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_KV)) {
          db.createObjectStore(STORE_KV);
        }
        if (!db.objectStoreNames.contains(STORE_SYNC)) {
          db.createObjectStore(STORE_SYNC, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

export async function idbWriteKv<T>(key: string, value: T): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_KV, 'readwrite');
      tx.objectStore(STORE_KV).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function idbReadKv<T>(key: string): Promise<T | null> {
  const db = await openOfflineDb();
  if (!db) return null;
  return new Promise<T | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_KV, 'readonly');
      const req = tx.objectStore(STORE_KV).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readSyncFallback(): OfflineSyncRecord[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(FALLBACK_SYNC_KEY);
    return raw ? (JSON.parse(raw) as OfflineSyncRecord[]) : [];
  } catch {
    return [];
  }
}

function writeSyncFallback(records: OfflineSyncRecord[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(FALLBACK_SYNC_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSyncQueueSync(): OfflineSyncRecord[] {
  return readSyncFallback();
}

export async function loadSyncQueueFromDb(): Promise<OfflineSyncRecord[]> {
  const db = await openOfflineDb();
  if (!db) return readSyncFallback();

  return new Promise<OfflineSyncRecord[]>((resolve) => {
    try {
      const tx = db.transaction(STORE_SYNC, 'readonly');
      const req = tx.objectStore(STORE_SYNC).getAll();
      req.onsuccess = () => {
        const rows = ((req.result as OfflineSyncRecord[]) ?? []).sort(
          (a, b) => b.createdAt - a.createdAt
        );
        if (rows.length > 0) {
          writeSyncFallback(rows);
          resolve(rows);
        } else {
          resolve(readSyncFallback());
        }
      };
      req.onerror = () => resolve(readSyncFallback());
    } catch {
      resolve(readSyncFallback());
    }
  });
}

export async function saveSyncQueueToDb(records: OfflineSyncRecord[]): Promise<void> {
  const capped = records.slice(0, 100);
  writeSyncFallback(capped);

  const db = await openOfflineDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_SYNC, 'readwrite');
      const store = tx.objectStore(STORE_SYNC);
      store.clear();
      for (const rec of capped) {
        store.put(rec);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function enqueueSyncRecordsSync(newRecords: OfflineSyncRecord[]): OfflineSyncRecord[] {
  const existing = readSyncFallback();
  const next = [...newRecords, ...existing].slice(0, 100);
  writeSyncFallback(next);
  void saveSyncQueueToDb(next);
  void registerBackgroundSyncTag();
  return next;
}

export async function registerBackgroundSyncTag(): Promise<void> {
  try {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const reg = (await navigator.serviceWorker.ready) as ServiceWorkerRegistration & {
      sync?: { register: (tag: string) => Promise<void> };
    };
    await reg.sync?.register('vayulog-sync-queue');
  } catch {
    // Background Sync API not supported in this browser; online listener handles flush
  }
}

export async function flushOfflineSyncQueue(options?: {
  syncEndpointUrl?: string;
  isOnline?: boolean;
}): Promise<{
  syncedCount: number;
  failedCount: number;
  remainingPending: number;
  queue: OfflineSyncRecord[];
}> {
  const online =
    options?.isOnline ?? (typeof navigator !== 'undefined' ? navigator.onLine : true);
  const current = await loadSyncQueueFromDb();

  if (!online) {
    return {
      syncedCount: 0,
      failedCount: 0,
      remainingPending: current.filter((r) => r.status !== 'SYNCED').length,
      queue: current,
    };
  }

  const endpoint =
    options?.syncEndpointUrl ??
    (typeof import.meta !== 'undefined' && import.meta.env
      ? ((import.meta.env.VITE_SYNC_API_URL as string | undefined) ?? '')
      : '');

  let syncedCount = 0;
  let failedCount = 0;
  const now = Date.now();

  const updated = await Promise.all(
    current.map(async (rec): Promise<OfflineSyncRecord> => {
      if (rec.status === 'SYNCED') return rec;

      if (endpoint.trim().length > 0) {
        try {
          const resp = await fetch(endpoint.trim(), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(rec),
          });
          if (resp.ok) {
            syncedCount += 1;
            return { ...rec, status: 'SYNCED', syncedAt: now };
          }
          failedCount += 1;
          return { ...rec, status: 'FAILED', retryCount: rec.retryCount + 1 };
        } catch {
          failedCount += 1;
          return { ...rec, status: 'FAILED', retryCount: rec.retryCount + 1 };
        }
      }

      // Standalone offline-first mode: mark synced cleanly when connection returns
      syncedCount += 1;
      return { ...rec, status: 'SYNCED', syncedAt: now };
    })
  );

  await saveSyncQueueToDb(updated);
  return {
    syncedCount,
    failedCount,
    remainingPending: updated.filter((r) => r.status !== 'SYNCED').length,
    queue: updated,
  };
}

export async function clearOfflineSyncQueue(): Promise<void> {
  await saveSyncQueueToDb([]);
}
