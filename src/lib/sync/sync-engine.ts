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

export async function pullFromSupabase(shopId: string): Promise<{
  ok: boolean;
  counts: { products: number; customers: number; bills: number; users: number };
  error: string | null;
}> {
  try {
    const res = await fetch(`/api/sync?pull=true&shopId=${encodeURIComponent(shopId)}`);
    if (!res.ok) {
      return { ok: false, counts: { products: 0, customers: 0, bills: 0, users: 0 }, error: `HTTP ${res.status}` };
    }
    const json = await res.json();
    if (!json.configured || !json.data) {
      return {
        ok: false,
        counts: { products: 0, customers: 0, bills: 0, users: 0 },
        error: json.error ?? 'Supabase not configured',
      };
    }

    const db = await getLocalDb();
    const { products, customers, vendors, users } = json.data as {
      products: Array<Record<string, unknown>>;
      customers: Array<Record<string, unknown>>;
      vendors: Array<Record<string, unknown>>;
      users: Array<Record<string, unknown>>;
    };

    const tx = db.transaction(['products', 'customers', 'vendors', 'users'], 'readwrite');
    for (const row of products) {
      await tx.objectStore('products').put({
        id: String(row.id),
        shopId: String(row.shop_id),
        barcode: String(row.barcode),
        masterBarcode: row.master_barcode ? String(row.master_barcode) : undefined,
        sku: String(row.sku),
        name: String(row.name),
        brand: String(row.brand ?? ''),
        category: String(row.category ?? 'General'),
        unit: (row.unit as 'pcs') ?? 'pcs',
        packSize: String(row.pack_size ?? '1 pc'),
        mrp: Number(row.mrp ?? 0),
        sellingPrice: Number(row.selling_price ?? 0),
        costPrice: Number(row.cost_price ?? 0),
        taxRate: Number(row.tax_rate ?? 0),
        hsnCode: row.hsn_code ? String(row.hsn_code) : undefined,
        stockQty: Number(row.stock_qty ?? 0),
        lowStockThreshold: Number(row.low_stock_threshold ?? 5),
        updatedAt: String(row.updated_at ?? new Date().toISOString()),
      });
    }
    for (const row of customers) {
      await tx.objectStore('customers').put({
        id: String(row.id),
        shopId: String(row.shop_id),
        phone: String(row.phone),
        name: String(row.name),
        email: row.email ? String(row.email) : undefined,
        address: row.address ? String(row.address) : undefined,
        gstin: row.gstin ? String(row.gstin) : undefined,
        loyaltyPoints: Number(row.loyalty_points ?? 0),
        totalSpent: Number(row.total_spent ?? 0),
        visitCount: Number(row.visit_count ?? 0),
        creditBalance: Number(row.credit_balance ?? 0),
        lastVisitAt: row.last_visit_at ? String(row.last_visit_at) : undefined,
        createdAt: String(row.created_at ?? new Date().toISOString()),
        updatedAt: String(row.updated_at ?? new Date().toISOString()),
      });
    }
    for (const row of vendors) {
      await tx.objectStore('vendors').put({
        id: String(row.id),
        shopId: String(row.shop_id),
        name: String(row.name),
        phone: String(row.phone ?? ''),
        gstin: row.gstin ? String(row.gstin) : undefined,
        address: row.address ? String(row.address) : undefined,
        createdAt: String(row.created_at ?? new Date().toISOString()),
        updatedAt: String(row.updated_at ?? new Date().toISOString()),
      });
    }
    for (const row of users) {
      await tx.objectStore('users').put({
        id: String(row.id),
        shopId: String(row.shop_id),
        name: String(row.name),
        email: String(row.email),
        pin: String(row.pin_hash),
        role: (row.role as 'owner') ?? 'cashier',
        authProvider: (row.auth_provider as 'pin') ?? 'pin',
        isActive: Boolean(row.is_active),
        createdAt: String(row.created_at ?? new Date().toISOString()),
        updatedAt: String(row.updated_at ?? new Date().toISOString()),
      });
    }
    await tx.done;

    return {
      ok: true,
      counts: {
        products: products.length,
        customers: customers.length,
        bills: (json.data.bills ?? []).length,
        users: users.length,
      },
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      counts: { products: 0, customers: 0, bills: 0, users: 0 },
      error: err instanceof Error ? err.message : 'Pull failed',
    };
  }
}
