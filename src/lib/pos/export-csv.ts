import type { Bill, ShopProduct } from '@/types/pos';

function escapeCsvCell(value: string | number | boolean | undefined): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function billsToCsv(bills: Bill[]): string {
  const header = [
    'Bill Number',
    'Date',
    'Customer Name',
    'Customer Phone',
    'Items Count',
    'Subtotal',
    'GST Tax',
    'Round Off',
    'Grand Total',
    'Payment Method',
  ];
  const rows = bills.map((b) => [
    b.billNumber,
    b.createdAt,
    b.customerName ?? 'Walk-in',
    b.customerPhone ?? '',
    b.items.reduce((sum, i) => sum + i.qty, 0),
    b.subtotal.toFixed(2),
    b.taxTotal.toFixed(2),
    b.roundOff.toFixed(2),
    b.grandTotal.toFixed(2),
    b.paymentMethod.toUpperCase(),
  ]);

  return [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}

export function inventoryToCsv(products: ShopProduct[]): string {
  const header = [
    'Barcode',
    'SKU',
    'Name',
    'Brand',
    'Category',
    'Pack Size',
    'Unit',
    'Stock Qty',
    'MRP',
    'Selling Price',
    'Cost Price',
    'GST %',
    'HSN',
  ];
  const rows = products.map((p) => [
    p.barcode,
    p.sku,
    p.name,
    p.brand,
    p.category,
    p.packSize,
    p.unit,
    p.stockQty,
    p.mrp.toFixed(2),
    p.sellingPrice.toFixed(2),
    p.costPrice.toFixed(2),
    p.taxRate,
    p.hsnCode ?? '',
  ]);

  return [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}

export function downloadCsvFile(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
