import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  AppUser,
  Bill,
  Customer,
  HeldBill,
  MasterProduct,
  ShopProduct,
  ShopProfile,
  StockMovement,
  SyncQueueItem,
  Vendor,
  VendorInvoice,
} from '@/types/pos';
import {
  createInitialShopInventory,
  createInitialVendors,
  MASTER_CATALOG_SEED,
} from '@/lib/data/master-catalog-seed';

interface MobilePosDB extends DBSchema {
  shop_profile: {
    key: string;
    value: ShopProfile;
  };
  master_products: {
    key: string; // barcode
    value: MasterProduct;
    indexes: { 'by-category': string };
  };
  products: {
    key: string; // id
    value: ShopProduct;
    indexes: { 'by-barcode': string; 'by-category': string; 'by-shop': string };
  };
  customers: {
    key: string; // id
    value: Customer;
    indexes: { 'by-phone': string; 'by-shop': string };
  };
  vendors: {
    key: string; // id
    value: Vendor;
    indexes: { 'by-shop': string };
  };
  vendor_invoices: {
    key: string; // id
    value: VendorInvoice;
    indexes: { 'by-date': string; 'by-shop': string };
  };
  bills: {
    key: string; // id
    value: Bill;
    indexes: { 'by-created': string; 'by-shop': string };
  };
  held_bills: {
    key: string;
    value: HeldBill;
  };
  stock_movements: {
    key: string;
    value: StockMovement;
    indexes: { 'by-created': string };
  };
  sync_queue: {
    key: string;
    value: SyncQueueItem;
    indexes: { 'by-created': string };
  };
  users: {
    key: string;
    value: AppUser;
    indexes: { 'by-email': string; 'by-pin': string };
  };
}

const DB_NAME = 'mobile-pos-local-v1';
const DB_VERSION = 3;
export const DEFAULT_SHOP_ID = '00000000-0000-4000-8000-000000000001';
const ACTIVE_SHOP_KEY = 'shoppulse_active_shop_id_v1';

export function getActiveShopId(): string {
  if (typeof window === 'undefined') return DEFAULT_SHOP_ID;
  return window.localStorage.getItem(ACTIVE_SHOP_KEY) || DEFAULT_SHOP_ID;
}

export function setActiveShopId(shopId: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(ACTIVE_SHOP_KEY, shopId);
  seedPromise = null;
}

let dbPromise: Promise<IDBPDatabase<MobilePosDB>> | null = null;

export function getLocalDb(): Promise<IDBPDatabase<MobilePosDB>> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('IndexedDB is only available in the browser'));
  }
  if (!dbPromise) {
    dbPromise = openDB<MobilePosDB>(DB_NAME, DB_VERSION, {
      blocking(_currentVersion, _blockedVersion, event) {
        (event.target as IDBDatabase | null)?.close();
      },
      upgrade(db, _oldVersion, _newVersion, transaction) {
        if (!db.objectStoreNames.contains('shop_profile')) {
          db.createObjectStore('shop_profile', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('master_products')) {
          const mp = db.createObjectStore('master_products', { keyPath: 'barcode' });
          mp.createIndex('by-category', 'category');
        }
        if (!db.objectStoreNames.contains('products')) {
          const products = db.createObjectStore('products', { keyPath: 'id' });
          products.createIndex('by-barcode', 'barcode', { unique: false });
          products.createIndex('by-category', 'category');
          products.createIndex('by-shop', 'shopId');
        } else {
          const pStore = transaction.objectStore('products');
          if (pStore.indexNames.contains('by-barcode')) {
            pStore.deleteIndex('by-barcode');
          }
          pStore.createIndex('by-barcode', 'barcode', { unique: false });
          if (!pStore.indexNames.contains('by-shop')) {
            pStore.createIndex('by-shop', 'shopId');
          }
        }
        if (!db.objectStoreNames.contains('customers')) {
          const customers = db.createObjectStore('customers', { keyPath: 'id' });
          customers.createIndex('by-phone', 'phone', { unique: false });
          customers.createIndex('by-shop', 'shopId');
        } else {
          const cStore = transaction.objectStore('customers');
          if (cStore.indexNames.contains('by-phone')) {
            cStore.deleteIndex('by-phone');
          }
          cStore.createIndex('by-phone', 'phone', { unique: false });
          if (!cStore.indexNames.contains('by-shop')) {
            cStore.createIndex('by-shop', 'shopId');
          }
        }
        if (!db.objectStoreNames.contains('vendors')) {
          const vendors = db.createObjectStore('vendors', { keyPath: 'id' });
          vendors.createIndex('by-shop', 'shopId');
        } else {
          const vStore = transaction.objectStore('vendors');
          if (!vStore.indexNames.contains('by-shop')) {
            vStore.createIndex('by-shop', 'shopId');
          }
        }
        if (!db.objectStoreNames.contains('vendor_invoices')) {
          const vi = db.createObjectStore('vendor_invoices', { keyPath: 'id' });
          vi.createIndex('by-date', 'createdAt');
          vi.createIndex('by-shop', 'shopId');
        } else {
          const viStore = transaction.objectStore('vendor_invoices');
          if (!viStore.indexNames.contains('by-shop')) {
            viStore.createIndex('by-shop', 'shopId');
          }
        }
        if (!db.objectStoreNames.contains('bills')) {
          const bills = db.createObjectStore('bills', { keyPath: 'id' });
          bills.createIndex('by-created', 'createdAt');
          bills.createIndex('by-shop', 'shopId');
        } else {
          const bStore = transaction.objectStore('bills');
          if (!bStore.indexNames.contains('by-shop')) {
            bStore.createIndex('by-shop', 'shopId');
          }
        }
        if (!db.objectStoreNames.contains('held_bills')) {
          db.createObjectStore('held_bills', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('stock_movements')) {
          const sm = db.createObjectStore('stock_movements', { keyPath: 'id' });
          sm.createIndex('by-created', 'createdAt');
        }
        if (!db.objectStoreNames.contains('sync_queue')) {
          const sq = db.createObjectStore('sync_queue', { keyPath: 'id' });
          sq.createIndex('by-created', 'createdAt');
        }
        if (!db.objectStoreNames.contains('users')) {
          const users = db.createObjectStore('users', { keyPath: 'id' });
          users.createIndex('by-email', 'email', { unique: true });
          users.createIndex('by-pin', 'pin');
        }
      },
    });
  }
  return dbPromise;
}

let seedPromise: Promise<ShopProfile> | null = null;

export function ensureSeededDatabase(): Promise<ShopProfile> {
  if (!seedPromise) {
    seedPromise = runEnsureSeededDatabase().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

async function runEnsureSeededDatabase(): Promise<ShopProfile> {
  const db = await getLocalDb();
  const profiles = await db.getAll('shop_profile');

  // Ensure default owner user exists even on upgraded DBs
  const existingUsers = await db.getAll('users');
  if (existingUsers.length === 0) {
    const now = new Date().toISOString();
    const shopId = profiles[0]?.id ?? DEFAULT_SHOP_ID;
    await db.put('users', {
      id: 'user-owner-1',
      shopId,
      name: profiles[0]?.ownerName ?? 'Rajesh Sharma',
      email: 'owner@gmail.com',
      pin: '1234',
      role: 'owner',
      authProvider: 'pin',
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
  }

  if (profiles.length > 0) {
    const activeId = getActiveShopId();
    const activeProfile = profiles.find((p) => p.id === activeId) ?? profiles[0];
    const shopId = activeProfile.id;
    const existingMasterCount = await db.count('master_products');
    if (existingMasterCount < MASTER_CATALOG_SEED.length) {
      const syncTx = db.transaction(['master_products', 'products'], 'readwrite');
      const shopProds = await syncTx.objectStore('products').index('by-shop').getAll(shopId);
      const shopBarcodeSet = new Set(shopProds.map((p) => p.barcode));
      for (const mp of MASTER_CATALOG_SEED) {
        await syncTx.objectStore('master_products').put(mp);
        if (!shopBarcodeSet.has(mp.barcode)) {
          await syncTx.objectStore('products').put({
            id: `prod-${shopId.slice(-6)}-${mp.barcode}`,
            shopId,
            barcode: mp.barcode,
            masterBarcode: mp.barcode,
            sku: mp.sku,
            name: mp.name,
            brand: mp.brand,
            category: mp.category,
            unit: mp.unit,
            packSize: mp.packSize,
            mrp: mp.mrp,
            sellingPrice: mp.defaultSellingPrice,
            costPrice: mp.defaultCostPrice,
            taxRate: mp.taxRate,
            hsnCode: mp.hsnCode,
            stockQty: 24,
            lowStockThreshold: 5,
            updatedAt: new Date().toISOString(),
          });
        }
      }
      await syncTx.done;
    }

    await enqueueInitialSeedIfNeeded(db);
    return activeProfile;
  }

  const now = new Date().toISOString();
  const defaultProfile: ShopProfile = {
    id: DEFAULT_SHOP_ID,
    name: 'Shree Sai Kirana & General Store',
    ownerName: 'Rajesh Sharma',
    phone: '9876543210',
    address: 'Shop 12, Main Market Road, Pune',
    gstin: '27AABCS1429B1Z1',
    currencySymbol: '₹',
    taxInclusive: true,
    receiptFooter: 'Thank you for shopping with us! Visit again.',
    paperWidthMm: 58,
    updatedAt: now,
  };

  const tx = db.transaction(
    ['shop_profile', 'master_products', 'products', 'vendors', 'customers'],
    'readwrite',
  );

  await tx.objectStore('shop_profile').put(defaultProfile);

  for (const mp of MASTER_CATALOG_SEED) {
    await tx.objectStore('master_products').put(mp);
  }

  for (const prod of createInitialShopInventory(DEFAULT_SHOP_ID)) {
    await tx.objectStore('products').put(prod);
  }

  for (const vendor of createInitialVendors(DEFAULT_SHOP_ID)) {
    await tx.objectStore('vendors').put(vendor);
  }

  await tx.objectStore('customers').put({
    id: 'cust-demo-1',
    shopId: DEFAULT_SHOP_ID,
    phone: '9876500001',
    name: 'Anita Deshmukh',
    loyaltyPoints: 45,
    totalSpent: 1450,
    visitCount: 4,
    creditBalance: 0,
    lastVisitAt: now,
    createdAt: now,
    updatedAt: now,
  });

  await tx.done;
  await enqueueInitialSeedIfNeeded(db);
  return defaultProfile;
}

const INITIAL_SYNC_FLAG = 'shoppulse_initial_seed_queued_v3';

async function enqueueInitialSeedIfNeeded(db: IDBPDatabase<MobilePosDB>): Promise<void> {
  if (typeof window === 'undefined') return;
  if (window.localStorage.getItem(INITIAL_SYNC_FLAG) === '1') return;

  const [profiles, masters, prods, vendors, customers, users] = await Promise.all([
    db.getAll('shop_profile'),
    db.getAll('master_products'),
    db.getAll('products'),
    db.getAll('vendors'),
    db.getAll('customers'),
    db.getAll('users'),
  ]);

  const tx = db.transaction('sync_queue', 'readwrite');
  const ts = new Date().toISOString();
  const putSync = (entityType: SyncQueueItem['entityType'], entityId: string, payload: unknown) =>
    tx.store.put({
      id: `init:${entityType}:${entityId}`,
      entityType,
      entityId,
      action: 'upsert',
      payload,
      attempts: 0,
      createdAt: ts,
    });

  for (const p of profiles) await putSync('shop_profile', p.id, p);
  for (const m of masters) await putSync('master_product', m.barcode, m);
  for (const prod of prods) await putSync('product', prod.id, prod);
  for (const v of vendors) await putSync('vendor', v.id, v);
  for (const c of customers) await putSync('customer', c.id, c);
  for (const u of users) await putSync('app_user', u.id, u);
  await tx.done;

  window.localStorage.setItem(INITIAL_SYNC_FLAG, '1');
}

export async function enqueueSync(
  entityType: SyncQueueItem['entityType'],
  entityId: string,
  payload: unknown,
  action: SyncQueueItem['action'] = 'upsert',
): Promise<void> {
  const db = await getLocalDb();
  const item: SyncQueueItem = {
    id: `${entityType}:${entityId}:${Date.now()}`,
    entityType,
    entityId,
    action,
    payload,
    attempts: 0,
    createdAt: new Date().toISOString(),
  };
  await db.put('sync_queue', item);
}
