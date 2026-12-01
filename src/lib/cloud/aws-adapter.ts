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
import type { CloudBackendAdapter, CloudSyncResult } from './adapter';

/**
 * Phase 2 AWS Adapter (API Gateway + Lambda/ECS + RDS PostgreSQL / Aurora).
 * Swap NEXT_PUBLIC_CLOUD_PROVIDER=aws and set NEXT_PUBLIC_AWS_API_URL to migrate off Supabase.
 */
export class AwsCloudAdapter implements CloudBackendAdapter {
  readonly providerName = 'aws' as const;
  private readonly apiBaseUrl: string | undefined;

  constructor() {
    this.apiBaseUrl = process.env.NEXT_PUBLIC_AWS_API_URL;
  }

  isConfigured(): boolean {
    return Boolean(this.apiBaseUrl && !this.apiBaseUrl.includes('your-aws-domain'));
  }

  private async postJson<T>(path: string, body: unknown): Promise<T> {
    if (!this.apiBaseUrl) {
      throw new Error('AWS API URL is not configured');
    }
    const res = await fetch(`${this.apiBaseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      throw new Error(`AWS API error (${res.status}): ${await res.text()}`);
    }
    return (await res.json()) as T;
  }

  async fetchMasterProductByBarcode(barcode: string): Promise<MasterProduct | null> {
    if (!this.isConfigured()) return null;
    const res = await fetch(`${this.apiBaseUrl}/master-products/${encodeURIComponent(barcode)}`);
    if (!res.ok) return null;
    return (await res.json()) as MasterProduct;
  }

  async fetchMasterCatalog(): Promise<MasterProduct[]> {
    if (!this.isConfigured()) return [];
    const res = await fetch(`${this.apiBaseUrl}/master-products`);
    if (!res.ok) return [];
    return (await res.json()) as MasterProduct[];
  }

  async pushShopProfile(profile: ShopProfile): Promise<void> {
    await this.postJson('/shops', profile);
  }

  async pushProduct(product: ShopProduct): Promise<void> {
    await this.postJson('/products', product);
  }

  async pushCustomer(customer: Customer): Promise<void> {
    await this.postJson('/customers', customer);
  }

  async pushVendor(vendor: Vendor): Promise<void> {
    await this.postJson('/vendors', vendor);
  }

  async pushVendorInvoice(invoice: VendorInvoice): Promise<void> {
    await this.postJson('/vendor-invoices', invoice);
  }

  async pushBill(bill: Bill): Promise<void> {
    await this.postJson('/bills', bill);
  }

  async pushStockMovement(movement: StockMovement): Promise<void> {
    await this.postJson('/stock-movements', movement);
  }

  async syncBatch(items: SyncQueueItem[]): Promise<CloudSyncResult> {
    if (!this.isConfigured() || items.length === 0) {
      return { syncedIds: [], failed: [] };
    }
    return this.postJson<CloudSyncResult>('/sync/batch', { items });
  }
}
