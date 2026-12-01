import { getCloudAdapter } from '@/lib/cloud';
import { getLocalDb } from '@/lib/db/local-db';
import type { SyncQueueItem } from '@/types/pos';

export interface SyncStatus {
  provider: 'supabase' | 'aws' | 'local-only';
  configured: boolean;
  pendingCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
}

export async function getPendingSyncCount(): Promise<number> {
  const db = await getLocalDb();
  return db.count('sync_queue');
}

export async function getPendingSyncItems(): Promise<SyncQueueItem[]> {
  const db = await getLocalDb();
  return db.getAllFromIndex('sync_queue', 'by-created');
}

export async function runCloudSync(): Promise<{
  synced: number;
  failed: number;
  remaining: number;
  error: string | null;
}> {
  const adapter = getCloudAdapter();
  const db = await getLocalDb();
  const pending = await db.getAllFromIndex('sync_queue', 'by-created');

  if (!adapter.isConfigured()) {
    return {
      synced: 0,
      failed: 0,
      remaining: pending.length,
      error: 'Cloud credentials not configured (running in local-first mode)',
    };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      synced: 0,
      failed: 0,
      remaining: pending.length,
      error: 'Device is offline — queued for sync when online',
    };
  }

  if (pending.length === 0) {
    return { synced: 0, failed: 0, remaining: 0, error: null };
  }

  const result = await adapter.syncBatch(pending);

  const tx = db.transaction('sync_queue', 'readwrite');
  for (const id of result.syncedIds) {
    await tx.store.delete(id);
  }
  for (const fail of result.failed) {
    const existing = await tx.store.get(fail.id);
    if (existing) {
      await tx.store.put({
        ...existing,
        attempts: existing.attempts + 1,
        lastError: fail.error,
      });
    }
  }
  await tx.done;

  const remaining = await db.count('sync_queue');
  return {
    synced: result.syncedIds.length,
    failed: result.failed.length,
    remaining,
    error: result.failed[0]?.error ?? null,
  };
}
