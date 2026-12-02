import { createClient, type SupabaseClient } from '@supabase/supabase-js';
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

export class SupabaseCloudAdapter implements CloudBackendAdapter {
  readonly providerName = 'supabase' as const;
  private client: SupabaseClient | null = null;

  constructor() {
    const url =
      process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
    const key =
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
    if (url && key && !url.includes('your-project-id')) {
      this.client = createClient(url, key);
    }
  }

  isConfigured(): boolean {
    // In the browser, /api/sync proxies to server-side Supabase env vars even if NEXT_PUBLIC_* is unset
    return this.client !== null || typeof window !== 'undefined';
  }

  async fetchMasterProductByBarcode(barcode: string): Promise<MasterProduct | null> {
    if (!this.client) return null;
    const { data, error } = await this.client
      .from('master_products')
      .select('*')
      .eq('barcode', barcode)
      .maybeSingle();

    if (error || !data) return null;
    return {
      barcode: data.barcode,
      sku: data.sku,
      name: data.name,
      brand: data.brand,
      category: data.category,
      unit: data.unit,
      packSize: data.pack_size,
      mrp: Number(data.mrp),
      defaultSellingPrice: Number(data.default_selling_price),
      defaultCostPrice: Number(data.default_cost_price),
      taxRate: Number(data.tax_rate),
      hsnCode: data.hsn_code ?? undefined,
      isActive: Boolean(data.is_active),
      updatedAt: data.updated_at,
    };
  }

  async fetchMasterCatalog(): Promise<MasterProduct[]> {
    if (!this.client) return [];
    const { data, error } = await this.client
      .from('master_products')
      .select('*')
      .eq('is_active', true)
      .limit(500);

    if (error || !data) return [];
    return data.map((row) => ({
      barcode: row.barcode,
      sku: row.sku,
      name: row.name,
      brand: row.brand,
      category: row.category,
      unit: row.unit,
      packSize: row.pack_size,
      mrp: Number(row.mrp),
      defaultSellingPrice: Number(row.default_selling_price),
      defaultCostPrice: Number(row.default_cost_price),
      taxRate: Number(row.tax_rate),
      hsnCode: row.hsn_code ?? undefined,
      isActive: Boolean(row.is_active),
      updatedAt: row.updated_at,
    }));
  }

  async pushShopProfile(profile: ShopProfile): Promise<void> {
    if (!this.client) return;
    const { error } = await this.client.from('shops').upsert({
      id: profile.id,
      name: profile.name,
      owner_name: profile.ownerName,
      phone: profile.phone,
      address: profile.address,
      gstin: profile.gstin ?? null,
      currency_symbol: profile.currencySymbol,
      tax_inclusive: profile.taxInclusive,
      receipt_footer: profile.receiptFooter,
      paper_width_mm: profile.paperWidthMm,
      updated_at: profile.updatedAt,
    });
    if (error) throw new Error(error.message);
  }

  async pushProduct(product: ShopProduct): Promise<void> {
    if (!this.client) return;
    const { error } = await this.client.from('products').upsert({
      id: product.id,
      shop_id: product.shopId,
      barcode: product.barcode,
      master_barcode: product.masterBarcode ?? null,
      sku: product.sku,
      name: product.name,
      brand: product.brand,
      category: product.category,
      unit: product.unit,
      pack_size: product.packSize,
      mrp: product.mrp,
      selling_price: product.sellingPrice,
      cost_price: product.costPrice,
      tax_rate: product.taxRate,
      hsn_code: product.hsnCode ?? null,
      stock_qty: product.stockQty,
      low_stock_threshold: product.lowStockThreshold,
      updated_at: product.updatedAt,
    });
    if (error) throw new Error(error.message);
  }

  async pushCustomer(customer: Customer): Promise<void> {
    if (!this.client) return;
    const { error } = await this.client.from('customers').upsert({
      id: customer.id,
      shop_id: customer.shopId,
      phone: customer.phone,
      name: customer.name,
      email: customer.email ?? null,
      address: customer.address ?? null,
      gstin: customer.gstin ?? null,
      loyalty_points: customer.loyaltyPoints,
      total_spent: customer.totalSpent,
      visit_count: customer.visitCount,
      credit_balance: customer.creditBalance,
      last_visit_at: customer.lastVisitAt ?? null,
      created_at: customer.createdAt,
      updated_at: customer.updatedAt,
    });
    if (error) throw new Error(error.message);
  }

  async pushVendor(vendor: Vendor): Promise<void> {
    if (!this.client) return;
    const { error } = await this.client.from('vendors').upsert({
      id: vendor.id,
      shop_id: vendor.shopId,
      name: vendor.name,
      phone: vendor.phone,
      gstin: vendor.gstin ?? null,
      address: vendor.address ?? null,
      created_at: vendor.createdAt,
      updated_at: vendor.updatedAt,
    });
    if (error) throw new Error(error.message);
  }

  async pushVendorInvoice(invoice: VendorInvoice): Promise<void> {
    if (!this.client) return;
    const { error: invErr } = await this.client.from('vendor_invoices').upsert({
      id: invoice.id,
      shop_id: invoice.shopId,
      vendor_id: invoice.vendorId,
      vendor_name: invoice.vendorName,
      invoice_number: invoice.invoiceNumber,
      invoice_date: invoice.invoiceDate,
      subtotal: invoice.subtotal,
      tax_total: invoice.taxTotal,
      total_amount: invoice.totalAmount,
      notes: invoice.notes ?? null,
      created_at: invoice.createdAt,
    });
    if (invErr) throw new Error(invErr.message);

    if (invoice.items.length > 0) {
      const { error: itemErr } = await this.client.from('vendor_invoice_items').upsert(
        invoice.items.map((item) => ({
          id: item.id,
          vendor_invoice_id: invoice.id,
          barcode: item.barcode,
          product_name: item.productName,
          qty: item.qty,
          cost_price: item.costPrice,
          mrp: item.mrp,
          selling_price: item.sellingPrice,
          tax_rate: item.taxRate,
          line_total: item.lineTotal,
        })),
      );
      if (itemErr) throw new Error(itemErr.message);
    }
  }

  async pushBill(bill: Bill): Promise<void> {
    if (!this.client) return;
    const { error: billErr } = await this.client.from('bills').upsert({
      id: bill.id,
      shop_id: bill.shopId,
      bill_number: bill.billNumber,
      customer_id: bill.customerId ?? null,
      customer_phone: bill.customerPhone ?? null,
      customer_name: bill.customerName ?? null,
      subtotal: bill.subtotal,
      discount_total: bill.discountTotal,
      tax_total: bill.taxTotal,
      round_off: bill.roundOff,
      grand_total: bill.grandTotal,
      total_cost: bill.totalCost,
      payment_method: bill.paymentMethod,
      amount_tendered: bill.amountTendered ?? null,
      change_due: bill.changeDue ?? null,
      printed: bill.printed,
      created_at: bill.createdAt,
    });
    if (billErr) throw new Error(billErr.message);

    if (bill.items.length > 0) {
      const { error: itemsErr } = await this.client.from('bill_items').insert(
        bill.items.map((item) => ({
          bill_id: bill.id,
          product_id: item.productId,
          barcode: item.barcode,
          name: item.name,
          qty: item.qty,
          mrp: item.mrp,
          unit_price: item.unitPrice,
          cost_price: item.costPrice,
          discount_amount: item.discountAmount,
          tax_rate: item.taxRate,
          tax_amount: item.taxAmount,
          line_total: item.lineTotal,
        })),
      );
      if (itemsErr && !itemsErr.message.includes('duplicate')) {
        throw new Error(itemsErr.message);
      }
    }
  }

  async pushStockMovement(movement: StockMovement): Promise<void> {
    if (!this.client) return;
    const { error } = await this.client.from('stock_movements').upsert({
      id: movement.id,
      shop_id: movement.shopId,
      product_id: movement.productId,
      barcode: movement.barcode,
      product_name: movement.productName,
      change_qty: movement.changeQty,
      reason: movement.reason,
      reference_id: movement.referenceId ?? null,
      created_at: movement.createdAt,
    });
    if (error) throw new Error(error.message);
  }

  async syncBatch(items: SyncQueueItem[]): Promise<CloudSyncResult> {
    const syncedIds: string[] = [];
    const failed: Array<{ id: string; error: string }> = [];

    if (items.length === 0) {
      return { syncedIds, failed };
    }

    // Prefer server-side /api/sync so Vercel Supabase integration env vars & service role work seamlessly
    if (typeof window !== 'undefined') {
      try {
        const res = await fetch('/api/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items }),
        });
        if (res.ok) {
          const data = (await res.json()) as CloudSyncResult & { configured?: boolean };
          if (data.configured !== false) {
            return { syncedIds: data.syncedIds ?? [], failed: data.failed ?? [] };
          }
        }
      } catch {
        // Fall through to direct client if /api/sync is unreachable
      }
    }

    if (!this.client) {
      return { syncedIds, failed };
    }

    for (const item of items) {
      try {
        switch (item.entityType) {
          case 'shop_profile':
            await this.pushShopProfile(item.payload as ShopProfile);
            break;
          case 'product':
            await this.pushProduct(item.payload as ShopProduct);
            break;
          case 'customer':
            await this.pushCustomer(item.payload as Customer);
            break;
          case 'vendor':
            await this.pushVendor(item.payload as Vendor);
            break;
          case 'vendor_invoice':
            await this.pushVendorInvoice(item.payload as VendorInvoice);
            break;
          case 'bill':
            await this.pushBill(item.payload as Bill);
            break;
          case 'stock_movement':
            await this.pushStockMovement(item.payload as StockMovement);
            break;
          case 'master_product': {
            const mp = item.payload as MasterProduct;
            if (this.client) {
              const { error } = await this.client.from('master_products').upsert({
                barcode: mp.barcode,
                sku: mp.sku,
                name: mp.name,
                brand: mp.brand,
                category: mp.category,
                unit: mp.unit,
                pack_size: mp.packSize,
                mrp: mp.mrp,
                default_selling_price: mp.defaultSellingPrice,
                default_cost_price: mp.defaultCostPrice,
                tax_rate: mp.taxRate,
                hsn_code: mp.hsnCode ?? null,
                is_active: mp.isActive,
                updated_at: mp.updatedAt,
              });
              if (error) throw new Error(error.message);
            }
            break;
          }
        }
        syncedIds.push(item.id);
      } catch (err) {
        failed.push({
          id: item.id,
          error: err instanceof Error ? err.message : 'Unknown sync error',
        });
      }
    }

    return { syncedIds, failed };
  }
}
