import { describe, expect, it } from 'vitest';
import {
  computeBillItem,
  computeBillTotals,
  generateBillNumber,
  normalizePhone,
  shopProductFromMaster,
} from '@/lib/pos/calculations';
import { billsToCsv, inventoryToCsv } from '@/lib/pos/export-csv';
import { parseVendorPurchaseCsv, vendorPurchaseTemplateCsv } from '@/lib/pos/vendor-import';
import { validateGmailOrEmail, validatePin } from '@/lib/auth/user-auth';
import { MASTER_CATALOG_SEED } from '@/lib/data/master-catalog-seed';
import { getCloudAdapter } from '@/lib/cloud';
import type { Bill } from '@/types/pos';

describe('POS billing calculations', () => {
  it('computes tax-inclusive GST item correctly', () => {
    const item = computeBillItem(
      {
        id: 'p1',
        barcode: '8901058851228',
        name: 'Maggi Noodles',
        unit: 'pack',
        mrp: 14,
        sellingPrice: 14,
        costPrice: 11.5,
        taxRate: 12,
      },
      2,
      0,
      true,
    );

    expect(item.lineTotal).toBe(28);
    expect(item.taxAmount).toBe(3); // 28 * 12 / 112 = 3.00
  });

  it('computes tax-exclusive GST item correctly', () => {
    const item = computeBillItem(
      {
        id: 'p2',
        barcode: '8901030865237',
        name: 'Detergent',
        unit: 'pack',
        mrp: 100,
        sellingPrice: 100,
        costPrice: 80,
        taxRate: 18,
      },
      1,
      0,
      false,
    );

    expect(item.taxAmount).toBe(18);
    expect(item.lineTotal).toBe(118);
  });

  it('computes bill totals and round-off accurately', () => {
    const item1 = computeBillItem(
      {
        id: 'p1',
        barcode: '8901058851228',
        name: 'Maggi',
        unit: 'pack',
        mrp: 14.3,
        sellingPrice: 14.3,
        costPrice: 11,
        taxRate: 12,
      },
      1,
      0,
      true,
    );

    const totals = computeBillTotals([item1], true);
    expect(totals.grandTotal).toBe(14);
    expect(totals.roundOff).toBe(-0.3);
    expect(totals.totalCost).toBe(11);
  });

  it('normalizes 10-digit customer phone numbers', () => {
    expect(normalizePhone('+91 98765-43210')).toBe('9876543210');
    expect(normalizePhone('9876543210')).toBe('9876543210');
  });

  it('generates formatted bill numbers', () => {
    const billNo = generateBillNumber(new Date('2026-12-01T10:00:00Z'), 7);
    expect(billNo).toBe('INV-20261201-0007');
  });

  it('maps Master Product Catalog entry to ShopProduct with all details', () => {
    const master = MASTER_CATALOG_SEED[0];
    const shopProd = shopProductFromMaster(master, 'shop-1', 25);

    expect(shopProd.barcode).toBe(master.barcode);
    expect(shopProd.name).toBe(master.name);
    expect(shopProd.brand).toBe(master.brand);
    expect(shopProd.taxRate).toBe(master.taxRate);
    expect(shopProd.stockQty).toBe(25);
    expect(shopProd.shopId).toBe('shop-1');
  });
});

describe('Master Catalog & Production Utilities', () => {
  it('ensures all Master Catalog barcodes are unique and valid', () => {
    const barcodes = MASTER_CATALOG_SEED.map((m) => m.barcode);
    expect(new Set(barcodes).size).toBe(barcodes.length);
    for (const item of MASTER_CATALOG_SEED) {
      expect(item.mrp).toBeGreaterThan(0);
      expect(item.defaultSellingPrice).toBeGreaterThan(0);
      expect(item.taxRate).toBeGreaterThanOrEqual(0);
    }
  });

  it('exports bills and inventory to valid CSV', () => {
    const sampleBill: Bill = {
      id: 'b1',
      shopId: 's1',
      billNumber: 'INV-20261201-0001',
      customerName: 'Anita, Jr.',
      customerPhone: '9876500001',
      items: [
        {
          productId: 'p1',
          barcode: '8901058851228',
          name: 'Maggi',
          unit: 'pack',
          qty: 2,
          mrp: 14,
          unitPrice: 14,
          costPrice: 11.5,
          discountAmount: 0,
          taxRate: 12,
          taxAmount: 3,
          lineTotal: 28,
        },
      ],
      subtotal: 25,
      discountTotal: 0,
      taxTotal: 3,
      roundOff: 0,
      grandTotal: 28,
      totalCost: 23,
      paymentMethod: 'upi',
      printed: true,
      createdAt: '2026-12-01T10:00:00.000Z',
    };

    const billsCsv = billsToCsv([sampleBill]);
    expect(billsCsv).toContain('Bill Number,Date,Customer Name');
    expect(billsCsv).toContain('"Anita, Jr."');
    expect(billsCsv).toContain('UPI');

    const prod = shopProductFromMaster(MASTER_CATALOG_SEED[0], 's1', 15);
    const invCsv = inventoryToCsv([prod]);
    expect(invCsv).toContain('Barcode,SKU,Name');
    expect(invCsv).toContain(prod.barcode);
  });

  it('defaults cloud adapter to supabase when env is unset', () => {
    const adapter = getCloudAdapter();
    expect(adapter.providerName).toBe('supabase');
  });

  it('validates PINs and Gmail addresses for user login & creation', () => {
    expect(validatePin('1234')).toBe(true);
    expect(validatePin('123456')).toBe(true);
    expect(validatePin('12')).toBe(false);
    expect(validatePin('abcd')).toBe(false);

    expect(validateGmailOrEmail('owner@gmail.com')).toBe(true);
    expect(validateGmailOrEmail('not-an-email')).toBe(false);
  });

  it('parses vendor purchase Excel/CSV template rows accurately', () => {
    const csv = vendorPurchaseTemplateCsv();
    const result = parseVendorPurchaseCsv(csv);
    expect(result.skippedRows).toBe(0);
    expect(result.items).toHaveLength(2);
    expect(result.items[0].barcode).toBe('8901058851228');
    expect(result.items[0].qty).toBe(24);
    expect(result.items[0].costPrice).toBe(11.5);
    expect(result.items[0].sellingPrice).toBe(14);
    expect(result.items[0].lineTotal).toBe(276);
  });
});
