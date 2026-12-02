import { roundCurrency } from '@/lib/pos/calculations';
import type { UnitType, VendorInvoiceItem } from '@/types/pos';

export interface ParsedVendorImportResult {
  items: VendorInvoiceItem[];
  skippedRows: number;
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function vendorPurchaseTemplateCsv(): string {
  const rows = [
    ['barcode', 'product_name', 'brand', 'category', 'unit', 'pack_size', 'qty', 'purchase_price', 'selling_price', 'mrp', 'tax_rate'],
    ['8901058851228', 'Maggi 2-Minute Masala Noodles', 'Nestle', 'Instant Food', 'pack', '70 g', '24', '11.50', '14.00', '14.00', '12'],
    ['8901063010017', 'Parle-G Original Gluco Biscuits', 'Parle', 'Biscuits & Snacks', 'pack', '80 g', '30', '8.20', '10.00', '10.00', '18'],
  ];
  return rows.map((r) => r.join(',')).join('\n');
}

export function parseVendorPurchaseCsv(csvText: string): ParsedVendorImportResult {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return { items: [], skippedRows: 0 };
  }

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/\s+/g, '_'));
  const colIdx = (names: string[]) => headers.findIndex((h) => names.includes(h));

  const iBarcode = colIdx(['barcode', 'ean', 'upc', 'sku']);
  const iName = colIdx(['product_name', 'name', 'item_name', 'product']);
  const iBrand = colIdx(['brand']);
  const iCategory = colIdx(['category']);
  const iUnit = colIdx(['unit']);
  const iPack = colIdx(['pack_size', 'pack']);
  const iQty = colIdx(['qty', 'quantity']);
  const iCost = colIdx(['purchase_price', 'cost_price', 'cost', 'rate']);
  const iSell = colIdx(['selling_price', 'sell_price', 'price']);
  const iMrp = colIdx(['mrp']);
  const iTax = colIdx(['tax_rate', 'gst', 'tax']);

  const items: VendorInvoiceItem[] = [];
  let skippedRows = 0;

  for (let r = 1; r < lines.length; r++) {
    const cols = splitCsvLine(lines[r]);
    const barcode = iBarcode >= 0 ? cols[iBarcode] : '';
    const productName = iName >= 0 ? cols[iName] : '';
    const qty = iQty >= 0 ? Number(cols[iQty]) : 0;
    const costPrice = iCost >= 0 ? Number(cols[iCost]) : 0;

    if (!barcode || !productName || !Number.isFinite(qty) || qty <= 0) {
      skippedRows++;
      continue;
    }

    const sellingPrice =
      iSell >= 0 && Number.isFinite(Number(cols[iSell])) && Number(cols[iSell]) > 0
        ? Number(cols[iSell])
        : roundCurrency(costPrice * 1.2);
    const mrp =
      iMrp >= 0 && Number.isFinite(Number(cols[iMrp])) && Number(cols[iMrp]) > 0
        ? Number(cols[iMrp])
        : sellingPrice;
    const taxRate =
      iTax >= 0 && Number.isFinite(Number(cols[iTax])) ? Number(cols[iTax]) : 0;

    items.push({
      id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `imp-${r}`,
      barcode,
      productName,
      brand: (iBrand >= 0 ? cols[iBrand] : '') || 'General',
      category: (iCategory >= 0 ? cols[iCategory] : '') || 'General',
      unit: ((iUnit >= 0 ? cols[iUnit] : 'pcs') || 'pcs') as UnitType,
      packSize: (iPack >= 0 ? cols[iPack] : '1 pc') || '1 pc',
      qty,
      costPrice: Math.max(0, Number.isFinite(costPrice) ? costPrice : 0),
      mrp,
      sellingPrice,
      taxRate,
      lineTotal: roundCurrency(qty * Math.max(0, Number.isFinite(costPrice) ? costPrice : 0)),
    });
  }

  return { items, skippedRows };
}
