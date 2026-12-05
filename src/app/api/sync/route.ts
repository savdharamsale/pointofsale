import { NextRequest, NextResponse } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AppUser,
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

function getServerSupabaseClient(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key || url.includes('your-project-id')) {
    return null;
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function GET(request: NextRequest) {
  const client = getServerSupabaseClient();
  const pull = request.nextUrl.searchParams.get('pull') === 'true';
  const shopId = request.nextUrl.searchParams.get('shopId');

  if (!pull) {
    return NextResponse.json({
      configured: client !== null,
      provider: 'supabase',
    });
  }

  if (!client) {
    return NextResponse.json({ configured: false, error: 'Supabase not configured' }, { status: 200 });
  }

  if (!shopId) {
    return NextResponse.json({ error: 'Missing shopId' }, { status: 400 });
  }

  const [shopsRes, mastersRes, prodsRes, custsRes, vendorsRes, billsRes, usersRes] =
    await Promise.all([
      client.from('shops').select('*').eq('id', shopId).limit(1),
      client.from('master_products').select('*').limit(500),
      client.from('products').select('*').eq('shop_id', shopId).limit(1000),
      client.from('customers').select('*').eq('shop_id', shopId).limit(1000),
      client.from('vendors').select('*').eq('shop_id', shopId).limit(500),
      client.from('bills').select('*, bill_items(*)').eq('shop_id', shopId).order('created_at', { ascending: false }).limit(500),
      client.from('app_users').select('*').eq('shop_id', shopId).limit(100),
    ]);

  return NextResponse.json({
    configured: true,
    provider: 'supabase',
    data: {
      shop: shopsRes.data?.[0] ?? null,
      masterProducts: mastersRes.data ?? [],
      products: prodsRes.data ?? [],
      customers: custsRes.data ?? [],
      vendors: vendorsRes.data ?? [],
      bills: billsRes.data ?? [],
      users: usersRes.data ?? [],
    },
  });
}

export async function POST(request: NextRequest) {
  const client = getServerSupabaseClient();
  if (!client) {
    return NextResponse.json(
      {
        syncedIds: [],
        failed: [],
        configured: false,
        error: 'Supabase environment variables not found on server.',
      },
      { status: 200 },
    );
  }

  let body: { items?: SyncQueueItem[] };
  try {
    body = (await request.json()) as { items?: SyncQueueItem[] };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const items = body.items ?? [];
  const syncedIds: string[] = [];
  const failed: Array<{ id: string; error: string }> = [];

  for (const item of items) {
    try {
      switch (item.entityType) {
        case 'shop_profile': {
          const p = item.payload as ShopProfile;
          const { error } = await client.from('shops').upsert({
            id: p.id,
            name: p.name,
            owner_name: p.ownerName,
            phone: p.phone,
            address: p.address,
            gstin: p.gstin ?? null,
            currency_symbol: p.currencySymbol,
            tax_inclusive: p.taxInclusive,
            receipt_footer: p.receiptFooter,
            paper_width_mm: p.paperWidthMm,
            updated_at: p.updatedAt,
          });
          if (error) throw new Error(error.message);
          break;
        }
        case 'master_product': {
          const mp = item.payload as MasterProduct;
          const { error } = await client.from('master_products').upsert({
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
          break;
        }
        case 'product': {
          const prod = item.payload as ShopProduct;
          const { error } = await client.from('products').upsert({
            id: prod.id,
            shop_id: prod.shopId,
            barcode: prod.barcode,
            master_barcode: prod.masterBarcode ?? null,
            sku: prod.sku,
            name: prod.name,
            brand: prod.brand,
            category: prod.category,
            unit: prod.unit,
            pack_size: prod.packSize,
            mrp: prod.mrp,
            selling_price: prod.sellingPrice,
            cost_price: prod.costPrice,
            tax_rate: prod.taxRate,
            hsn_code: prod.hsnCode ?? null,
            stock_qty: prod.stockQty,
            low_stock_threshold: prod.lowStockThreshold,
            updated_at: prod.updatedAt,
          });
          if (error) throw new Error(error.message);
          break;
        }
        case 'customer': {
          const c = item.payload as Customer;
          const { error } = await client.from('customers').upsert({
            id: c.id,
            shop_id: c.shopId,
            phone: c.phone,
            name: c.name,
            email: c.email ?? null,
            address: c.address ?? null,
            gstin: c.gstin ?? null,
            loyalty_points: c.loyaltyPoints,
            total_spent: c.totalSpent,
            visit_count: c.visitCount,
            credit_balance: c.creditBalance,
            last_visit_at: c.lastVisitAt ?? null,
            created_at: c.createdAt,
            updated_at: c.updatedAt,
          });
          if (error) throw new Error(error.message);
          break;
        }
        case 'vendor': {
          const v = item.payload as Vendor;
          const { error } = await client.from('vendors').upsert({
            id: v.id,
            shop_id: v.shopId,
            name: v.name,
            phone: v.phone,
            gstin: v.gstin ?? null,
            address: v.address ?? null,
            created_at: v.createdAt,
            updated_at: v.updatedAt,
          });
          if (error) throw new Error(error.message);
          break;
        }
        case 'vendor_invoice': {
          const inv = item.payload as VendorInvoice;
          const { error: invErr } = await client.from('vendor_invoices').upsert({
            id: inv.id,
            shop_id: inv.shopId,
            vendor_id: inv.vendorId,
            vendor_name: inv.vendorName,
            invoice_number: inv.invoiceNumber,
            invoice_date: inv.invoiceDate,
            subtotal: inv.subtotal,
            tax_total: inv.taxTotal,
            total_amount: inv.totalAmount,
            notes: inv.notes ?? null,
            created_at: inv.createdAt,
          });
          if (invErr) throw new Error(invErr.message);

          if (inv.items.length > 0) {
            const { error: itemErr } = await client.from('vendor_invoice_items').upsert(
              inv.items.map((it) => ({
                id: it.id,
                vendor_invoice_id: inv.id,
                barcode: it.barcode,
                product_name: it.productName,
                qty: it.qty,
                cost_price: it.costPrice,
                mrp: it.mrp,
                selling_price: it.sellingPrice,
                tax_rate: it.taxRate,
                line_total: it.lineTotal,
              })),
            );
            if (itemErr) throw new Error(itemErr.message);
          }
          break;
        }
        case 'bill': {
          const bill = item.payload as Bill;
          const { error: billErr } = await client.from('bills').upsert({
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
            const { error: itemsErr } = await client.from('bill_items').insert(
              bill.items.map((bi) => ({
                bill_id: bill.id,
                product_id: bi.productId,
                barcode: bi.barcode,
                name: bi.name,
                qty: bi.qty,
                mrp: bi.mrp,
                unit_price: bi.unitPrice,
                cost_price: bi.costPrice,
                discount_amount: bi.discountAmount,
                tax_rate: bi.taxRate,
                tax_amount: bi.taxAmount,
                line_total: bi.lineTotal,
              })),
            );
            if (itemsErr && !itemsErr.message.includes('duplicate')) {
              throw new Error(itemsErr.message);
            }
          }
          break;
        }
        case 'stock_movement': {
          const mv = item.payload as StockMovement;
          const { error } = await client.from('stock_movements').upsert({
            id: mv.id,
            shop_id: mv.shopId,
            product_id: mv.productId,
            barcode: mv.barcode,
            product_name: mv.productName,
            change_qty: mv.changeQty,
            reason: mv.reason,
            reference_id: mv.referenceId ?? null,
            created_at: mv.createdAt,
          });
          if (error) throw new Error(error.message);
          break;
        }
        case 'app_user': {
          const u = item.payload as AppUser;
          const { error } = await client.from('app_users').upsert({
            id: u.id,
            shop_id: u.shopId,
            name: u.name,
            email: u.email,
            pin_hash: u.pin,
            role: u.role,
            auth_provider: u.authProvider,
            is_active: u.isActive,
            created_at: u.createdAt,
            updated_at: u.updatedAt,
          });
          if (error) throw new Error(error.message);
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

  return NextResponse.json({
    configured: true,
    syncedIds,
    failed,
  });
}
