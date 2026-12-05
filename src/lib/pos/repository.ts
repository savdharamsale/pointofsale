import { getCloudAdapter } from '@/lib/cloud';
import { createInitialVendors, MASTER_CATALOG_SEED } from '@/lib/data/master-catalog-seed';
import {
  enqueueSync,
  ensureSeededDatabase,
  getActiveShopId,
  getLocalDb,
} from '@/lib/db/local-db';
import {
  computeBillTotals,
  generateBillNumber,
  normalizePhone,
  roundCurrency,
  shopProductFromMaster,
} from '@/lib/pos/calculations';
import type {
  AnalyticsSnapshot,
  Bill,
  BillItem,
  Customer,
  HeldBill,
  MasterProduct,
  PaymentMethod,
  ShopProduct,
  ShopProfile,
  StockMovement,
  Vendor,
  VendorInvoice,
  VendorInvoiceItem,
} from '@/types/pos';

export interface BarcodeLookupResult {
  source: 'shop_inventory' | 'master_local' | 'master_cloud' | 'not_found';
  shopProduct?: ShopProduct;
  masterProduct?: MasterProduct;
}

/**
 * Looks up a scanned barcode in:
 * 1. Shop's local inventory (IndexedDB)
 * 2. Local Master Product Catalog (IndexedDB)
 * 3. Cloud Master Product Catalog (Supabase / AWS if online & configured)
 */
export async function lookupBarcode(barcode: string): Promise<BarcodeLookupResult> {
  const clean = barcode.trim();
  if (!clean) return { source: 'not_found' };

  const db = await getLocalDb();
  const activeShopId = getActiveShopId();
  const shopProds = await db.getAllFromIndex('products', 'by-barcode', clean);
  const shopProd = shopProds.find((p) => p.shopId === activeShopId);
  if (shopProd) {
    return { source: 'shop_inventory', shopProduct: shopProd };
  }

  const localMaster = await db.get('master_products', clean);
  if (localMaster) {
    return { source: 'master_local', masterProduct: localMaster };
  }

  const cloud = getCloudAdapter();
  if (cloud.isConfigured() && (typeof navigator === 'undefined' || navigator.onLine)) {
    try {
      const cloudMaster = await cloud.fetchMasterProductByBarcode(clean);
      if (cloudMaster) {
        await db.put('master_products', cloudMaster);
        return { source: 'master_cloud', masterProduct: cloudMaster };
      }
    } catch {
      // Ignore network errors in offline-first mode
    }
  }

  return { source: 'not_found' };
}

export async function addMasterProductToShopInventory(
  master: MasterProduct,
  shopId: string,
  initialStock = 0,
): Promise<ShopProduct> {
  const db = await getLocalDb();
  const matches = await db.getAllFromIndex('products', 'by-barcode', master.barcode);
  const existing = matches.find((p) => p.shopId === shopId);
  if (existing) return existing;

  const product = shopProductFromMaster(master, shopId, initialStock);
  await db.put('products', product);
  await enqueueSync('product', product.id, product);
  return product;
}

export async function createCustomProduct(input: {
  shopId: string;
  barcode: string;
  name: string;
  brand: string;
  category: string;
  unit: ShopProduct['unit'];
  packSize: string;
  mrp: number;
  sellingPrice: number;
  costPrice: number;
  taxRate: number;
  hsnCode?: string;
  stockQty: number;
  saveToMasterCatalog: boolean;
}): Promise<ShopProduct> {
  const db = await getLocalDb();
  const now = new Date().toISOString();
  const sku = `${input.brand.slice(0, 4).toUpperCase() || 'ITEM'}-${input.barcode.slice(-4)}`;

  if (input.saveToMasterCatalog) {
    const master: MasterProduct = {
      barcode: input.barcode,
      sku,
      name: input.name,
      brand: input.brand,
      category: input.category,
      unit: input.unit,
      packSize: input.packSize,
      mrp: input.mrp,
      defaultSellingPrice: input.sellingPrice,
      defaultCostPrice: input.costPrice,
      taxRate: input.taxRate,
      hsnCode: input.hsnCode,
      isActive: true,
      updatedAt: now,
    };
    await db.put('master_products', master);
    await enqueueSync('master_product', master.barcode, master);
  }

  const product: ShopProduct = {
    id: crypto.randomUUID(),
    shopId: input.shopId,
    barcode: input.barcode,
    masterBarcode: input.saveToMasterCatalog ? input.barcode : undefined,
    sku,
    name: input.name,
    brand: input.brand,
    category: input.category,
    unit: input.unit,
    packSize: input.packSize,
    mrp: input.mrp,
    sellingPrice: input.sellingPrice,
    costPrice: input.costPrice,
    taxRate: input.taxRate,
    hsnCode: input.hsnCode,
    stockQty: input.stockQty,
    lowStockThreshold: 5,
    updatedAt: now,
  };

  await db.put('products', product);
  await enqueueSync('product', product.id, product);
  return product;
}

export async function findCustomerByPhone(phone: string): Promise<Customer | null> {
  const normalized = normalizePhone(phone);
  if (normalized.length < 10) return null;
  const db = await getLocalDb();
  const activeShopId = getActiveShopId();
  const matches = await db.getAllFromIndex('customers', 'by-phone', normalized);
  return matches.find((c) => c.shopId === activeShopId) ?? null;
}

export async function upsertCustomer(input: {
  shopId: string;
  phone: string;
  name: string;
  email?: string;
  address?: string;
  gstin?: string;
}): Promise<Customer> {
  const db = await getLocalDb();
  const normalized = normalizePhone(input.phone);
  const matches = await db.getAllFromIndex('customers', 'by-phone', normalized);
  const existing = matches.find((c) => c.shopId === input.shopId);
  const now = new Date().toISOString();

  const customer: Customer = existing
    ? {
        ...existing,
        name: input.name.trim() || existing.name,
        email: input.email ?? existing.email,
        address: input.address ?? existing.address,
        gstin: input.gstin ?? existing.gstin,
        updatedAt: now,
      }
    : {
        id: crypto.randomUUID(),
        shopId: input.shopId,
        phone: normalized,
        name: input.name.trim() || `Customer ${normalized.slice(-4)}`,
        email: input.email,
        address: input.address,
        gstin: input.gstin,
        loyaltyPoints: 0,
        totalSpent: 0,
        visitCount: 0,
        creditBalance: 0,
        createdAt: now,
        updatedAt: now,
      };

  await db.put('customers', customer);
  await enqueueSync('customer', customer.id, customer);
  return customer;
}

export async function completeSale(input: {
  shopProfile: ShopProfile;
  items: BillItem[];
  paymentMethod: PaymentMethod;
  amountTendered?: number;
  customer?: Customer | null;
  printed: boolean;
}): Promise<Bill> {
  const db = await getLocalDb();
  const now = new Date().toISOString();
  const totals = computeBillTotals(input.items, input.shopProfile.taxInclusive);
  const todayCount = (await db.count('bills')) + 1;
  const billNumber = generateBillNumber(new Date(), todayCount);

  const changeDue =
    input.paymentMethod === 'cash' && input.amountTendered !== undefined
      ? roundCurrency(Math.max(0, input.amountTendered - totals.grandTotal))
      : undefined;

  const bill: Bill = {
    id: crypto.randomUUID(),
    shopId: input.shopProfile.id,
    billNumber,
    customerId: input.customer?.id,
    customerPhone: input.customer?.phone,
    customerName: input.customer?.name,
    items: input.items,
    subtotal: totals.subtotal,
    discountTotal: totals.discountTotal,
    taxTotal: totals.taxTotal,
    roundOff: totals.roundOff,
    grandTotal: totals.grandTotal,
    totalCost: totals.totalCost,
    paymentMethod: input.paymentMethod,
    amountTendered: input.amountTendered,
    changeDue,
    printed: input.printed,
    createdAt: now,
  };

  const movements: StockMovement[] = [];
  const updatedProducts: ShopProduct[] = [];

  const tx = db.transaction(['bills', 'products', 'customers', 'stock_movements'], 'readwrite');
  await tx.objectStore('bills').put(bill);

  for (const item of input.items) {
    const product = await tx.objectStore('products').get(item.productId);
    if (product) {
      const updated: ShopProduct = {
        ...product,
        stockQty: roundCurrency(Math.max(0, product.stockQty - item.qty)),
        updatedAt: now,
      };
      await tx.objectStore('products').put(updated);
      updatedProducts.push(updated);
    }

    const movement: StockMovement = {
      id: crypto.randomUUID(),
      shopId: input.shopProfile.id,
      productId: item.productId,
      barcode: item.barcode,
      productName: item.name,
      changeQty: -item.qty,
      reason: 'sale',
      referenceId: bill.id,
      createdAt: now,
    };
    await tx.objectStore('stock_movements').put(movement);
    movements.push(movement);
  }

  let updatedCustomer: Customer | null = null;
  if (input.customer) {
    const existingCust = await tx.objectStore('customers').get(input.customer.id);
    if (existingCust) {
      const earnedPoints = Math.floor(totals.grandTotal / 100);
      updatedCustomer = {
        ...existingCust,
        totalSpent: roundCurrency(existingCust.totalSpent + totals.grandTotal),
        visitCount: existingCust.visitCount + 1,
        loyaltyPoints: existingCust.loyaltyPoints + earnedPoints,
        creditBalance:
          input.paymentMethod === 'credit'
            ? roundCurrency(existingCust.creditBalance + totals.grandTotal)
            : existingCust.creditBalance,
        lastVisitAt: now,
        updatedAt: now,
      };
      await tx.objectStore('customers').put(updatedCustomer);
    }
  }

  await tx.done;

  await enqueueSync('bill', bill.id, bill);
  for (const prod of updatedProducts) {
    await enqueueSync('product', prod.id, prod);
  }
  for (const mv of movements) {
    await enqueueSync('stock_movement', mv.id, mv);
  }
  if (updatedCustomer) {
    await enqueueSync('customer', updatedCustomer.id, updatedCustomer);
  }

  return bill;
}

export async function processVendorInvoice(input: {
  shopId: string;
  vendor: Vendor;
  invoiceNumber: string;
  invoiceDate: string;
  items: VendorInvoiceItem[];
  notes?: string;
}): Promise<VendorInvoice> {
  const db = await getLocalDb();
  const now = new Date().toISOString();

  let subtotal = 0;
  let taxTotal = 0;
  for (const item of input.items) {
    const base = item.costPrice * item.qty;
    const tax = roundCurrency((base * item.taxRate) / 100);
    subtotal += base;
    taxTotal += tax;
  }
  subtotal = roundCurrency(subtotal);
  taxTotal = roundCurrency(taxTotal);

  const invoice: VendorInvoice = {
    id: crypto.randomUUID(),
    shopId: input.shopId,
    vendorId: input.vendor.id,
    vendorName: input.vendor.name,
    invoiceNumber: input.invoiceNumber.trim(),
    invoiceDate: input.invoiceDate,
    items: input.items,
    subtotal,
    taxTotal,
    totalAmount: roundCurrency(subtotal + taxTotal),
    notes: input.notes,
    createdAt: now,
  };

  const updatedProducts: ShopProduct[] = [];
  const movements: StockMovement[] = [];

  const tx = db.transaction(['vendor_invoices', 'products', 'stock_movements'], 'readwrite');
  await tx.objectStore('vendor_invoices').put(invoice);

  const productIndex = tx.objectStore('products').index('by-barcode');

  for (const item of input.items) {
    const matches = await productIndex.getAll(item.barcode);
    const existing = matches.find((p) => p.shopId === input.shopId);
    let savedProduct: ShopProduct;

    if (existing) {
      savedProduct = {
        ...existing,
        stockQty: roundCurrency(existing.stockQty + item.qty),
        costPrice: item.costPrice,
        mrp: item.mrp,
        sellingPrice: item.sellingPrice,
        taxRate: item.taxRate,
        updatedAt: now,
      };
    } else {
      savedProduct = {
        id: crypto.randomUUID(),
        shopId: input.shopId,
        barcode: item.barcode,
        masterBarcode: item.barcode,
        sku: `${item.brand.slice(0, 4).toUpperCase() || 'VND'}-${item.barcode.slice(-4)}`,
        name: item.productName,
        brand: item.brand,
        category: item.category,
        unit: item.unit,
        packSize: item.packSize,
        mrp: item.mrp,
        sellingPrice: item.sellingPrice,
        costPrice: item.costPrice,
        taxRate: item.taxRate,
        hsnCode: item.hsnCode,
        stockQty: item.qty,
        lowStockThreshold: 5,
        updatedAt: now,
      };
    }

    await tx.objectStore('products').put(savedProduct);
    updatedProducts.push(savedProduct);

    const movement: StockMovement = {
      id: crypto.randomUUID(),
      shopId: input.shopId,
      productId: savedProduct.id,
      barcode: savedProduct.barcode,
      productName: savedProduct.name,
      changeQty: item.qty,
      reason: 'vendor_invoice',
      referenceId: invoice.id,
      createdAt: now,
    };
    await tx.objectStore('stock_movements').put(movement);
    movements.push(movement);
  }

  await tx.done;

  await enqueueSync('vendor_invoice', invoice.id, invoice);
  for (const p of updatedProducts) {
    await enqueueSync('product', p.id, p);
  }
  for (const mv of movements) {
    await enqueueSync('stock_movement', mv.id, mv);
  }

  return invoice;
}

export async function markBillPrinted(billId: string): Promise<void> {
  const db = await getLocalDb();
  const bill = await db.get('bills', billId);
  if (!bill) return;
  const updated = { ...bill, printed: true };
  await db.put('bills', updated);
  await enqueueSync('bill', updated.id, updated);
}

export async function saveHeldBill(held: HeldBill): Promise<void> {
  const db = await getLocalDb();
  await db.put('held_bills', held);
}

export async function removeHeldBill(id: string): Promise<void> {
  const db = await getLocalDb();
  await db.delete('held_bills', id);
}

export async function updateShopProduct(product: ShopProduct): Promise<ShopProduct> {
  const db = await getLocalDb();
  const updated: ShopProduct = {
    ...product,
    updatedAt: new Date().toISOString(),
  };
  await db.put('products', updated);
  await enqueueSync('product', updated.id, updated);
  return updated;
}

export async function adjustProductStock(
  productId: string,
  newQty: number,
  shopId: string,
): Promise<ShopProduct | null> {
  const db = await getLocalDb();
  const prod = await db.get('products', productId);
  if (!prod) return null;
  const now = new Date().toISOString();
  const diff = roundCurrency(newQty - prod.stockQty);
  const updated: ShopProduct = {
    ...prod,
    stockQty: Math.max(0, newQty),
    updatedAt: now,
  };
  await db.put('products', updated);

  const mv: StockMovement = {
    id: crypto.randomUUID(),
    shopId,
    productId: prod.id,
    barcode: prod.barcode,
    productName: prod.name,
    changeQty: diff,
    reason: 'manual_adjustment',
    createdAt: now,
  };
  await db.put('stock_movements', mv);
  await enqueueSync('product', updated.id, updated);
  await enqueueSync('stock_movement', mv.id, mv);
  return updated;
}

export async function saveShopProfile(profile: ShopProfile): Promise<ShopProfile> {
  const db = await getLocalDb();
  const updated = { ...profile, updatedAt: new Date().toISOString() };
  await db.put('shop_profile', updated);
  await enqueueSync('shop_profile', updated.id, updated);
  return updated;
}

export async function settleCustomerCredit(
  customerId: string,
  amountPaid: number,
): Promise<Customer | null> {
  const db = await getLocalDb();
  const existing = await db.get('customers', customerId);
  if (!existing) return null;
  const updated: Customer = {
    ...existing,
    creditBalance: roundCurrency(Math.max(0, existing.creditBalance - Math.max(0, amountPaid))),
    updatedAt: new Date().toISOString(),
  };
  await db.put('customers', updated);
  await enqueueSync('customer', updated.id, updated);
  return updated;
}

export async function saveVendor(vendor: Omit<Vendor, 'id' | 'createdAt' | 'updatedAt'>): Promise<Vendor> {
  const db = await getLocalDb();
  const now = new Date().toISOString();
  const created: Vendor = {
    ...vendor,
    id: crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
  };
  await db.put('vendors', created);
  await enqueueSync('vendor', created.id, created);
  return created;
}

export async function computeAnalyticsSnapshot(): Promise<AnalyticsSnapshot> {
  const profile = await ensureSeededDatabase();
  const db = await getLocalDb();
  const [bills, products, invoices] = await Promise.all([
    db.getAllFromIndex('bills', 'by-shop', profile.id),
    db.getAllFromIndex('products', 'by-shop', profile.id),
    db.getAllFromIndex('vendor_invoices', 'by-shop', profile.id),
  ]);

  const todayKey = new Date().toISOString().slice(0, 10);
  const paymentBreakdown: Record<PaymentMethod, number> = {
    cash: 0,
    upi: 0,
    card: 0,
    credit: 0,
  };

  let totalRevenue = 0;
  let totalCost = 0;
  let totalTaxCollected = 0;
  let todayRevenue = 0;
  let todayBills = 0;

  const productMap = new Map<string, { barcode: string; name: string; qtySold: number; revenue: number }>();
  const dailyMap = new Map<string, { date: string; revenue: number; bills: number }>();

  for (const bill of bills) {
    totalRevenue += bill.grandTotal;
    totalCost += bill.totalCost;
    totalTaxCollected += bill.taxTotal;
    paymentBreakdown[bill.paymentMethod] = roundCurrency(
      paymentBreakdown[bill.paymentMethod] + bill.grandTotal,
    );

    const dateKey = bill.createdAt.slice(0, 10);
    if (dateKey === todayKey) {
      todayRevenue += bill.grandTotal;
      todayBills += 1;
    }

    const dayEntry = dailyMap.get(dateKey) ?? { date: dateKey, revenue: 0, bills: 0 };
    dayEntry.revenue = roundCurrency(dayEntry.revenue + bill.grandTotal);
    dayEntry.bills += 1;
    dailyMap.set(dateKey, dayEntry);

    for (const item of bill.items) {
      const existing = productMap.get(item.barcode) ?? {
        barcode: item.barcode,
        name: item.name,
        qtySold: 0,
        revenue: 0,
      };
      existing.qtySold = roundCurrency(existing.qtySold + item.qty);
      existing.revenue = roundCurrency(existing.revenue + item.lineTotal);
      productMap.set(item.barcode, existing);
    }
  }

  const totalVendorSpend = roundCurrency(invoices.reduce((sum, inv) => sum + inv.totalAmount, 0));
  const topProducts = Array.from(productMap.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5);

  const lowStockProducts = products
    .filter((p) => p.stockQty <= p.lowStockThreshold)
    .sort((a, b) => a.stockQty - b.stockQty);

  const dailyRevenue = Array.from(dailyMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-7);

  return {
    totalRevenue: roundCurrency(totalRevenue),
    totalProfit: roundCurrency(totalRevenue - totalCost),
    totalBills: bills.length,
    avgBasketSize: bills.length > 0 ? roundCurrency(totalRevenue / bills.length) : 0,
    totalTaxCollected: roundCurrency(totalTaxCollected),
    totalVendorSpend,
    todayRevenue: roundCurrency(todayRevenue),
    todayBills,
    paymentBreakdown,
    topProducts,
    lowStockProducts,
    dailyRevenue,
  };
}

export async function createNewStore(input: {
  name: string;
  ownerName: string;
  phone: string;
  address: string;
  gstin?: string;
  ownerEmail: string;
  ownerPin: string;
  paperWidthMm?: 58 | 80;
  seedStarterCatalog?: boolean;
}): Promise<ShopProfile> {
  const db = await getLocalDb();
  const now = new Date().toISOString();
  const shopId = crypto.randomUUID();

  const shop: ShopProfile = {
    id: shopId,
    name: input.name.trim(),
    ownerName: input.ownerName.trim(),
    phone: input.phone.trim(),
    address: input.address.trim(),
    gstin: input.gstin?.trim() || undefined,
    currencySymbol: '₹',
    taxInclusive: true,
    receiptFooter: 'Thank you for shopping with us! Visit again.',
    paperWidthMm: input.paperWidthMm ?? 58,
    updatedAt: now,
  };

  await db.put('shop_profile', shop);
  await enqueueSync('shop_profile', shop.id, shop);

  const ownerUser = {
    id: crypto.randomUUID(),
    shopId,
    name: input.ownerName.trim(),
    email: input.ownerEmail.trim().toLowerCase(),
    pin: input.ownerPin.trim() || '1234',
    role: 'owner' as const,
    authProvider: 'pin' as const,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };
  await db.put('users', ownerUser);
  await enqueueSync('app_user', ownerUser.id, ownerUser);

  for (const v of createInitialVendors(shopId)) {
    const vendor = { ...v, id: `${v.id}-${shopId.slice(0, 6)}` };
    await db.put('vendors', vendor);
    await enqueueSync('vendor', vendor.id, vendor);
  }

  if (input.seedStarterCatalog) {
    for (const mp of MASTER_CATALOG_SEED) {
      const prod = shopProductFromMaster(mp, shopId, 20);
      await db.put('products', prod);
      await enqueueSync('product', prod.id, prod);
    }
  }

  return shop;
}
