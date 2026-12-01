import type { BillItem, MasterProduct, ShopProduct } from '@/types/pos';

export interface BillTotals {
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  roundOff: number;
  grandTotal: number;
  totalCost: number;
}

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Computes line item pricing, tax, and total.
 * In tax-inclusive mode (standard Indian retail MRP), unitPrice already includes GST.
 */
export function computeBillItem(
  product: Pick<
    ShopProduct,
    'id' | 'barcode' | 'name' | 'unit' | 'mrp' | 'sellingPrice' | 'costPrice' | 'taxRate'
  >,
  qty: number,
  discountAmount = 0,
  taxInclusive = true,
): BillItem {
  const safeQty = Math.max(0.001, qty);
  const gross = roundCurrency(product.sellingPrice * safeQty);
  const safeDiscount = Math.min(Math.max(0, discountAmount), gross);
  const netAfterDiscount = roundCurrency(gross - safeDiscount);

  let taxAmount = 0;
  let lineTotal = netAfterDiscount;

  if (product.taxRate > 0) {
    if (taxInclusive) {
      // GST is already inside netAfterDiscount: tax = net * r / (100 + r)
      taxAmount = roundCurrency((netAfterDiscount * product.taxRate) / (100 + product.taxRate));
      lineTotal = netAfterDiscount;
    } else {
      taxAmount = roundCurrency((netAfterDiscount * product.taxRate) / 100);
      lineTotal = roundCurrency(netAfterDiscount + taxAmount);
    }
  }

  return {
    productId: product.id,
    barcode: product.barcode,
    name: product.name,
    unit: product.unit,
    qty: safeQty,
    mrp: product.mrp,
    unitPrice: product.sellingPrice,
    costPrice: product.costPrice,
    discountAmount: safeDiscount,
    taxRate: product.taxRate,
    taxAmount,
    lineTotal,
  };
}

export function computeBillTotals(items: BillItem[], taxInclusive = true): BillTotals {
  let subtotal = 0;
  let discountTotal = 0;
  let taxTotal = 0;
  let rawGrandTotal = 0;
  let totalCost = 0;

  for (const item of items) {
    const lineGross = item.unitPrice * item.qty;
    subtotal += taxInclusive ? item.lineTotal - item.taxAmount : lineGross - item.discountAmount;
    discountTotal += item.discountAmount;
    taxTotal += item.taxAmount;
    rawGrandTotal += item.lineTotal;
    totalCost += item.costPrice * item.qty;
  }

  subtotal = roundCurrency(subtotal);
  discountTotal = roundCurrency(discountTotal);
  taxTotal = roundCurrency(taxTotal);
  totalCost = roundCurrency(totalCost);

  const roundedGrandTotal = Math.round(rawGrandTotal);
  const roundOff = roundCurrency(roundedGrandTotal - rawGrandTotal);

  return {
    subtotal,
    discountTotal,
    taxTotal,
    roundOff,
    grandTotal: roundedGrandTotal,
    totalCost,
  };
}

export function generateBillNumber(date = new Date(), sequence?: number): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const suffix =
    sequence !== undefined
      ? String(sequence).padStart(4, '0')
      : String(Math.floor(1000 + Math.random() * 9000));
  return `INV-${yyyy}${mm}${dd}-${suffix}`;
}

export function normalizePhone(raw: string): string {
  return raw.replace(/\D/g, '').slice(-10);
}

export function shopProductFromMaster(master: MasterProduct, shopId: string, initialStock = 0): ShopProduct {
  return {
    id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `prod-${Date.now()}`,
    shopId,
    barcode: master.barcode,
    masterBarcode: master.barcode,
    sku: master.sku,
    name: master.name,
    brand: master.brand,
    category: master.category,
    unit: master.unit,
    packSize: master.packSize,
    mrp: master.mrp,
    sellingPrice: master.defaultSellingPrice,
    costPrice: master.defaultCostPrice,
    taxRate: master.taxRate,
    hsnCode: master.hsnCode,
    stockQty: initialStock,
    lowStockThreshold: 5,
    updatedAt: new Date().toISOString(),
  };
}
