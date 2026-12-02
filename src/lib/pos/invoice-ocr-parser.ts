import { roundCurrency } from '@/lib/pos/calculations';
import type { MasterProduct, VendorInvoiceItem } from '@/types/pos';

export interface ParsedOcrInvoice {
  vendorName?: string;
  invoiceNumber?: string;
  invoiceDate?: string;
  items: VendorInvoiceItem[];
}

function findMasterMatch(
  rawText: string,
  masterCatalog: MasterProduct[],
): MasterProduct | undefined {
  const barcodeMatch = rawText.match(/\b(\d{8,14})\b/);
  if (barcodeMatch) {
    const byBarcode = masterCatalog.find((m) => m.barcode === barcodeMatch[1]);
    if (byBarcode) return byBarcode;
  }

  const lower = rawText.toLowerCase();
  return masterCatalog.find((m) => {
    const words = m.name
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 4);
    if (words.length === 0) return false;
    const hitCount = words.filter((w) => lower.includes(w)).length;
    return hitCount >= Math.min(2, words.length);
  });
}

function normalizeDateString(raw: string): string | undefined {
  const iso = raw.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];

  const dmy = raw.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})\b/);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    return `${dmy[3]}-${mm}-${dd}`;
  }
  return undefined;
}

/**
 * Parses markdown/text output from LlamaIndex LiteParse (OCRia-nano-1)
 * into structured vendor invoice metadata and line items.
 */
export function parseOcrInvoiceText(
  rawText: string,
  masterCatalog: MasterProduct[],
): ParsedOcrInvoice {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let vendorName: string | undefined;
  let invoiceNumber: string | undefined;
  let invoiceDate: string | undefined;

  for (const line of lines.slice(0, 15)) {
    if (!invoiceNumber) {
      const invMatch = line.match(
        /(?:invoice\s*(?:no|num|number|#)?|inv\s*(?:no|#)?|bill\s*(?:no|#)?)\s*[:.\-]?\s*([A-Z0-9\-\/]{3,24})/i,
      );
      if (invMatch) invoiceNumber = invMatch[1].trim();
    }
    if (!invoiceDate) {
      const d = normalizeDateString(line);
      if (d) invoiceDate = d;
    }
    if (!vendorName) {
      const vMatch = line.match(/^(?:vendor|supplier|from|distributor)\s*[:\-]\s*(.+)$/i);
      if (vMatch) vendorName = vMatch[1].trim();
    }
  }

  const items: VendorInvoiceItem[] = [];

  for (const line of lines) {
    // Skip markdown table separator rows and headers
    if (/^\|[\s\-:|]+\|$/.test(line)) continue;
    if (/\b(item|description|particulars)\b.*\b(qty|quantity|rate|price|amount)\b/i.test(line)) {
      continue;
    }

    // 1. Markdown table row from OCRia-nano-1 LayoutNet: | Item | Qty | Rate | Amount |
    if (line.startsWith('|') && line.endsWith('|')) {
      const cells = line
        .split('|')
        .map((c) => c.trim())
        .filter(Boolean);
      if (cells.length >= 3) {
        const numericCells = cells
          .map((c) => Number(c.replace(/[₹$,]/g, '')))
          .filter((n) => Number.isFinite(n) && n > 0);
        const nameCell = cells.find((c) => /[a-zA-Z]{2,}/.test(c) && !/^\d+$/.test(c));

        if (nameCell && numericCells.length >= 2) {
          const qty = numericCells[0];
          const costPrice = numericCells[1];
          const master = findMasterMatch(cells.join(' '), masterCatalog);
          const sellingPrice = master?.defaultSellingPrice ?? roundCurrency(costPrice * 1.18);
          const mrp = master?.mrp ?? sellingPrice;

          items.push({
            id: crypto.randomUUID(),
            barcode: master?.barcode ?? `OCR-${Date.now().toString().slice(-6)}-${items.length + 1}`,
            productName: master?.name ?? nameCell,
            brand: master?.brand ?? 'Vendor',
            category: master?.category ?? 'General',
            unit: master?.unit ?? 'pcs',
            packSize: master?.packSize ?? '1 pc',
            qty,
            costPrice,
            mrp,
            sellingPrice,
            taxRate: master?.taxRate ?? 12,
            hsnCode: master?.hsnCode,
            lineTotal: roundCurrency(qty * costPrice),
          });
          continue;
        }
      }
    }

    // 2. Plain text line: "<Product Name> <Qty> <Rate> [Total]"
    const plainMatch = line.match(
      /^(?:\d+[.)]\s*)?([A-Za-z][A-Za-z0-9\s\-&'().]{2,50}?)\s+(\d+(?:\.\d+)?)\s+(?:pcs|pack|kg|g|l|ml|box)?\s*[x@×]?\s*[₹$]?\s*(\d+(?:\.\d{1,2})?)(?:\s+[₹$]?\s*(\d+(?:\.\d{1,2})?))?$/i,
    );
    if (plainMatch) {
      const rawName = plainMatch[1].trim();
      if (/^(subtotal|total|grand total|gst|tax|discount|round off)$/i.test(rawName)) {
        continue;
      }
      const qty = Number(plainMatch[2]);
      const costPrice = Number(plainMatch[3]);
      if (qty > 0 && costPrice > 0) {
        const master = findMasterMatch(rawName, masterCatalog);
        const sellingPrice = master?.defaultSellingPrice ?? roundCurrency(costPrice * 1.18);
        items.push({
          id: crypto.randomUUID(),
          barcode: master?.barcode ?? `OCR-${Date.now().toString().slice(-6)}-${items.length + 1}`,
          productName: master?.name ?? rawName,
          brand: master?.brand ?? 'Vendor',
          category: master?.category ?? 'General',
          unit: master?.unit ?? 'pcs',
          packSize: master?.packSize ?? '1 pc',
          qty,
          costPrice,
          mrp: master?.mrp ?? sellingPrice,
          sellingPrice,
          taxRate: master?.taxRate ?? 12,
          hsnCode: master?.hsnCode,
          lineTotal: roundCurrency(qty * costPrice),
        });
      }
    }
  }

  return {
    vendorName,
    invoiceNumber,
    invoiceDate,
    items,
  };
}
