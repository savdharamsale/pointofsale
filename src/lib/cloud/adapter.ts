import type {
  Bill,
  Customer,
  MasterProduct,
  ShopProduct,
  ShopProfile,
  StockMovement,
  SyncQueueItem,
  Vendor,
  VendorInvoice,
} from '@/types/pos';

export interface CloudSyncResult {
  syncedIds: string[];
  failed: Array<{ id: string; error: string }>;
}

/**
 * Cloud backend abstraction so the Mobile POS can run on Supabase + Vercel in Phase 1
 * and migrate cleanly to AWS (API Gateway + Lambda/ECS + RDS Postgres) in Phase 2.
 */
export interface CloudBackendAdapter {
  readonly providerName: 'supabase' | 'aws' | 'local-only';
  isConfigured(): boolean;
  syncBatch(items: SyncQueueItem[]): Promise<CloudSyncResult>;
  fetchMasterProductByBarcode(barcode: string): Promise<MasterProduct | null>;
  fetchMasterCatalog(): Promise<MasterProduct[]>;
  pushShopProfile(profile: ShopProfile): Promise<void>;
  pushProduct(product: ShopProduct): Promise<void>;
  pushCustomer(customer: Customer): Promise<void>;
  pushVendor(vendor: Vendor): Promise<void>;
  pushVendorInvoice(invoice: VendorInvoice): Promise<void>;
  pushBill(bill: Bill): Promise<void>;
  pushStockMovement(movement: StockMovement): Promise<void>;
}
