import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialJobCardState } from '../src/state/dialogueEngine';
import {
  commitJobCardSideEffects,
  DEFAULT_VAN_INVENTORY,
  resetAllLocalStores,
} from '../src/state/inventoryStore';
import {
  clearOfflineSyncQueue,
  flushOfflineSyncQueue,
  loadSyncQueueFromDb,
} from '../src/state/offlineSyncDb';
import { BluetoothHeadsetController } from '../src/voice/bluetoothHeadset';

describe('Offline-First IndexedDB Sync Queue & Bluetooth Neckband Ergonomics', () => {
  beforeEach(async () => {
    resetAllLocalStores();
    await clearOfflineSyncQueue();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('queues job commit, stock deduction, and warranty claim offline and flushes when online', async () => {
    const jobCard = {
      ...createInitialJobCardState(),
      brand: 'LG',
      tonnage: '1.5 Ton',
      acType: 'Split AC',
      refrigerant: 'R32',
      pressurePsi: 115,
      partReplaced: 'Outdoor Capacitor',
      serviceChargeInr: 1800,
      paymentMode: 'UPI' as const,
      warrantyFlag: true,
    };

    const result = commitJobCardSideEffects(jobCard, DEFAULT_VAN_INVENTORY, [], []);
    expect(result.syncQueue.length).toBe(3);
    expect(result.syncQueue.map((r) => r.kind)).toEqual(
      expect.arrayContaining(['JOB_COMMIT', 'STOCK_DEDUCT', 'WARRANTY_CLAIM'])
    );
    expect(result.syncQueue.every((r) => r.status === 'PENDING')).toBe(true);

    // Offline flush attempt leaves records safely PENDING
    const offlineFlush = await flushOfflineSyncQueue({ isOnline: false });
    expect(offlineFlush.syncedCount).toBe(0);
    expect(offlineFlush.remainingPending).toBe(3);

    // Back on 4G/5G: flush drains all 3 records cleanly
    const onlineFlush = await flushOfflineSyncQueue({ isOnline: true });
    expect(onlineFlush.syncedCount).toBe(3);
    expect(onlineFlush.remainingPending).toBe(0);

    const persisted = await loadSyncQueueFromDb();
    expect(persisted.every((r) => r.status === 'SYNCED' && r.syncedAt !== null)).toBe(true);
  });

  it('maps Bluetooth neckband MediaSession & hardware keys to Mic, Barge-In, Confirm, and Cancel', async () => {
    const handlers = new Map<string, () => void>();
    vi.stubGlobal('navigator', {
      userAgent: 'jsdom',
      mediaSession: {
        metadata: null,
        playbackState: 'none',
        setActionHandler: (action: string, fn: (() => void) | null) => {
          if (fn) handlers.set(action, fn);
          else handlers.delete(action);
        },
      },
    });

    let speaking = false;
    const onToggleMic = vi.fn();
    const onBargeIn = vi.fn();
    const onConfirm = vi.fn();
    const onCancelOrHold = vi.fn();

    const bt = new BluetoothHeadsetController({
      isTtsSpeaking: () => speaking,
      onToggleMic,
      onBargeIn,
      onConfirm,
      onCancelOrHold,
    });

    await bt.enablePocketMode();
    expect(bt.isPocketModeActive()).toBe(true);

    // When TTS is idle, Play/Pause toggles hands-free mic
    handlers.get('play')?.();
    expect(onToggleMic).toHaveBeenCalledTimes(1);

    // When TTS is speaking, MediaPlayPause hardware key triggers Barge-In Interrupt!
    speaking = true;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'MediaPlayPause' }));
    expect(onBargeIn).toHaveBeenCalledTimes(1);

    // Next track confirms, Prev track cancels/holds
    handlers.get('nexttrack')?.();
    expect(onConfirm).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'MediaTrackPrevious' }));
    expect(onCancelOrHold).toHaveBeenCalledTimes(1);

    bt.detach();
    expect(bt.isPocketModeActive()).toBe(false);
  });
});
