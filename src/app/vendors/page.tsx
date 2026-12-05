'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Download,
  FileScan,
  FileSpreadsheet,
  Plus,
  Trash2,
  Truck,
  Upload,
} from 'lucide-react';
import { BarcodeScannerModal } from '@/components/BarcodeScannerModal';
import { QuickAddProductModal } from '@/components/QuickAddProductModal';
import {
  VendorItemPromptModal,
  type VendorPromptDraft,
} from '@/components/VendorItemPromptModal';
import { ensureSeededDatabase, getLocalDb } from '@/lib/db/local-db';
import { roundCurrency } from '@/lib/pos/calculations';
import { downloadCsvFile } from '@/lib/pos/export-csv';
import {
  lookupBarcode,
  processVendorInvoice,
  saveVendor,
} from '@/lib/pos/repository';
import {
  parseVendorPurchaseCsv,
  vendorPurchaseTemplateCsv,
} from '@/lib/pos/vendor-import';
import type {
  ShopProfile,
  Vendor,
  VendorInvoice,
  VendorInvoiceItem,
} from '@/types/pos';

export default function VendorsPage() {
  const [shop, setShop] = useState<ShopProfile | null>(null);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [invoices, setInvoices] = useState<VendorInvoice[]>([]);
  const [selectedVendorId, setSelectedVendorId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [items, setItems] = useState<VendorInvoiceItem[]>([]);
  const [notes, setNotes] = useState('');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [quickAddBarcode, setQuickAddBarcode] = useState<string | null>(null);
  const [promptDraft, setPromptDraft] = useState<VendorPromptDraft | null>(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const ocrInputRef = useRef<HTMLInputElement | null>(null);
  const [showNewVendor, setShowNewVendor] = useState(false);
  const [newVendorName, setNewVendorName] = useState('');
  const [newVendorPhone, setNewVendorPhone] = useState('');
  const [newVendorGstin, setNewVendorGstin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3200);
  }, []);

  const loadData = useCallback(async () => {
    const profile = await ensureSeededDatabase();
    setShop(profile);
    const db = await getLocalDb();
    const [allVendors, allInvoices] = await Promise.all([
      db.getAllFromIndex('vendors', 'by-shop', profile.id),
      db.getAllFromIndex('vendor_invoices', 'by-shop', profile.id),
    ]);
    setVendors(allVendors);
    if (allVendors.length > 0 && !selectedVendorId) {
      setSelectedVendorId(allVendors[0].id);
    }
    setInvoices(allInvoices.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }, [selectedVendorId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleBarcodeForInvoice = async (rawBarcode: string) => {
    const barcode = rawBarcode.trim();
    if (!barcode) return;

    const existingIdx = items.findIndex((i) => i.barcode === barcode);
    if (existingIdx >= 0) {
      setItems((prev) =>
        prev.map((item, idx) =>
          idx === existingIdx
            ? {
                ...item,
                qty: item.qty + 1,
                lineTotal: roundCurrency((item.qty + 1) * item.costPrice),
              }
            : item,
        ),
      );
      return;
    }

    const res = await lookupBarcode(barcode);
    if (res.source === 'shop_inventory' && res.shopProduct) {
      const p = res.shopProduct;
      setPromptDraft({
        barcode: p.barcode,
        productName: p.name,
        brand: p.brand,
        category: p.category,
        unit: p.unit,
        packSize: p.packSize,
        defaultCostPrice: p.costPrice,
        defaultSellingPrice: p.sellingPrice,
        defaultMrp: p.mrp,
        taxRate: p.taxRate,
        hsnCode: p.hsnCode,
      });
      return;
    }

    if ((res.source === 'master_local' || res.source === 'master_cloud') && res.masterProduct) {
      const m = res.masterProduct;
      setPromptDraft({
        barcode: m.barcode,
        productName: m.name,
        brand: m.brand,
        category: m.category,
        unit: m.unit,
        packSize: m.packSize,
        defaultCostPrice: m.defaultCostPrice,
        defaultSellingPrice: m.defaultSellingPrice,
        defaultMrp: m.mrp,
        taxRate: m.taxRate,
        hsnCode: m.hsnCode,
      });
      return;
    }

    setQuickAddBarcode(barcode);
  };

  const handleExcelCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const { items: parsed, skippedRows } = parseVendorPurchaseCsv(text);
    if (parsed.length === 0) {
      showToast('No valid rows found. Download the Excel/CSV template to see the required columns.');
    } else {
      setItems((prev) => [...prev, ...parsed]);
      showToast(
        `Imported ${parsed.length} items from ${file.name}${skippedRows > 0 ? ` (${skippedRows} skipped)` : ''}`,
      );
    }
    e.target.value = '';
  };

  const handleOcrInvoiceUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setOcrLoading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/ocr-invoice', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'OCR invoice scan failed');
        return;
      }

      const parsed = data.parsed as {
        vendorName?: string;
        invoiceNumber?: string;
        invoiceDate?: string;
        items?: VendorInvoiceItem[];
      };

      if (parsed.invoiceNumber && !invoiceNumber) {
        setInvoiceNumber(parsed.invoiceNumber);
      }
      if (parsed.invoiceDate) {
        setInvoiceDate(parsed.invoiceDate);
      }
      if (parsed.items && parsed.items.length > 0) {
        setItems((prev) => [...prev, ...parsed.items!]);
        showToast(`OCRia-nano-1 extracted ${parsed.items.length} items from ${file.name}`);
      } else {
        showToast(`Scanned via ${data.engine}, but no table rows matched. Try CSV or barcode scan.`);
      }
    } catch {
      showToast('Failed to scan invoice with OCRia-nano-1');
    } finally {
      setOcrLoading(false);
      e.target.value = '';
    }
  };

  const updateItemField = (
    id: string,
    field: 'qty' | 'costPrice' | 'sellingPrice' | 'mrp',
    value: number,
  ) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const next = { ...item, [field]: Math.max(0, value) };
        next.lineTotal = roundCurrency(next.qty * next.costPrice);
        return next;
      }),
    );
  };

  const invoiceTotals = useMemo(() => {
    let subtotal = 0;
    let taxTotal = 0;
    for (const item of items) {
      const base = item.qty * item.costPrice;
      subtotal += base;
      taxTotal += (base * item.taxRate) / 100;
    }
    return {
      subtotal: roundCurrency(subtotal),
      taxTotal: roundCurrency(taxTotal),
      total: roundCurrency(subtotal + taxTotal),
    };
  }, [items]);

  const handleSaveVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop || !newVendorName.trim()) return;
    const created = await saveVendor({
      shopId: shop.id,
      name: newVendorName.trim(),
      phone: newVendorPhone.trim(),
      gstin: newVendorGstin.trim() || undefined,
    });
    setNewVendorName('');
    setNewVendorPhone('');
    setNewVendorGstin('');
    setShowNewVendor(false);
    setSelectedVendorId(created.id);
    await loadData();
    showToast(`Vendor added: ${created.name}`);
  };

  const handleSubmitInvoice = async () => {
    if (!shop || !selectedVendorId || !invoiceNumber.trim() || items.length === 0) {
      showToast('Select vendor, enter invoice number, and add at least 1 product.');
      return;
    }
    const vendor = vendors.find((v) => v.id === selectedVendorId);
    if (!vendor) return;

    setSubmitting(true);
    try {
      const saved = await processVendorInvoice({
        shopId: shop.id,
        vendor,
        invoiceNumber,
        invoiceDate,
        items,
        notes: notes.trim() || undefined,
      });
      setItems([]);
      setInvoiceNumber('');
      setNotes('');
      await loadData();
      showToast(`Invoice ${saved.invoiceNumber} saved & stock updated!`);
    } finally {
      setSubmitting(false);
    }
  };

  const currency = shop?.currencySymbol ?? '₹';

  return (
    <div className="space-y-4">
      {toast && (
        <div className="fixed top-14 left-1/2 z-40 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-lg">
          {toast}
        </div>
      )}

      {/* New Vendor Invoice (GRN) Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Truck className="h-5 w-5 text-emerald-600" />
            <h2 className="text-base font-bold text-slate-900">Vendor Invoice Intake (Restock)</h2>
          </div>
          <button
            type="button"
            onClick={() => setShowNewVendor((s) => !s)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" />
            New Vendor
          </button>
        </div>

        {showNewVendor && (
          <form onSubmit={handleSaveVendor} className="rounded-xl bg-slate-50 p-3 space-y-2 border border-slate-200">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                type="text"
                required
                value={newVendorName}
                onChange={(e) => setNewVendorName(e.target.value)}
                placeholder="Vendor / Distributor Name *"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <input
                type="tel"
                value={newVendorPhone}
                onChange={(e) => setNewVendorPhone(e.target.value)}
                placeholder="Phone Number"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={newVendorGstin}
                onChange={(e) => setNewVendorGstin(e.target.value)}
                placeholder="GSTIN (optional)"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
            >
              Save Vendor
            </button>
          </form>
        )}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-600">Vendor *</label>
            <select
              value={selectedVendorId}
              onChange={(e) => setSelectedVendorId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
            >
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600">Vendor Invoice # *</label>
            <input
              type="text"
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              placeholder="e.g. SUP-2026-089"
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600">Invoice Date</label>
            <input
              type="date"
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
            />
          </div>
        </div>

        {/* Scan Barcode to Add to Vendor Invoice */}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!barcodeInput.trim()) return;
            await handleBarcodeForInvoice(barcodeInput);
            setBarcodeInput('');
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={barcodeInput}
            onChange={(e) => setBarcodeInput(e.target.value)}
            placeholder="Scan or type product barcode to add to invoice..."
            className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <Camera className="h-4 w-4" />
            Scan
          </button>
        </form>

        {/* OCRia-nano-1 Invoice Scan & Excel/CSV Bulk Purchase Import */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2">
          <input
            ref={ocrInputRef}
            type="file"
            accept=".pdf,image/*"
            onChange={handleOcrInvoiceUpload}
            className="hidden"
          />
          <button
            type="button"
            disabled={ocrLoading}
            onClick={() => ocrInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            <FileScan className="h-3.5 w-3.5" />
            {ocrLoading ? 'Scanning (OCRia)...' : 'Scan Invoice PDF/Photo (OCRia-nano-1)'}
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleExcelCsvUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
          >
            <Upload className="h-3.5 w-3.5" />
            Import Excel / CSV
          </button>
          <button
            type="button"
            onClick={() =>
              downloadCsvFile('vendor-purchase-template.csv', vendorPurchaseTemplateCsv())
            }
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
          >
            <Download className="h-3.5 w-3.5" />
            Sample Template
          </button>
        </div>

        {/* Invoice Line Items */}
        {items.length > 0 && (
          <div className="space-y-2">
            {items.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-900">{item.productName}</div>
                    <div className="text-[10px] text-slate-500">
                      Barcode: {item.barcode} • GST {item.taxRate}%
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                    className="text-rose-600 p-1"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-2 text-[11px]">
                  <div>
                    <label className="text-slate-500">Qty</label>
                    <input
                      type="number"
                      value={item.qty}
                      onChange={(e) => updateItemField(item.id, 'qty', Number(e.target.value))}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="text-slate-500">Cost</label>
                    <input
                      type="number"
                      step="0.01"
                      value={item.costPrice}
                      onChange={(e) =>
                        updateItemField(item.id, 'costPrice', Number(e.target.value))
                      }
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="text-slate-500">Sell Price</label>
                    <input
                      type="number"
                      step="0.01"
                      value={item.sellingPrice}
                      onChange={(e) =>
                        updateItemField(item.id, 'sellingPrice', Number(e.target.value))
                      }
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="text-slate-500">MRP</label>
                    <input
                      type="number"
                      step="0.01"
                      value={item.mrp}
                      onChange={(e) => updateItemField(item.id, 'mrp', Number(e.target.value))}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
                    />
                  </div>
                </div>
              </div>
            ))}

            <div className="flex items-center justify-between rounded-xl bg-slate-900 px-3 py-2.5 text-xs text-white">
              <div>
                <div>
                  Subtotal: {currency}
                  {invoiceTotals.subtotal.toFixed(2)} + GST {currency}
                  {invoiceTotals.taxTotal.toFixed(2)}
                </div>
                <div className="text-sm font-bold">
                  Total: {currency}
                  {invoiceTotals.total.toFixed(2)}
                </div>
              </div>
              <button
                type="button"
                onClick={handleSubmitInvoice}
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
              >
                <CheckCircle2 className="h-4 w-4" />
                {submitting ? 'Saving...' : 'Save & Restock'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Past Vendor Invoices */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center gap-2">
          <FileSpreadsheet className="h-4 w-4 text-slate-600" />
          <h3 className="text-sm font-semibold text-slate-900">
            Recent Vendor Invoices ({invoices.length})
          </h3>
        </div>
        {invoices.length === 0 ? (
          <p className="text-xs text-slate-500">
            No vendor invoices recorded yet. Scan products above to restock inventory from a vendor bill.
          </p>
        ) : (
          <div className="space-y-2">
            {invoices.map((inv) => (
              <div
                key={inv.id}
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-900">
                    {inv.invoiceNumber} • {inv.vendorName}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {inv.invoiceDate} • {inv.items.length} products restocked
                  </div>
                </div>
                <div className="text-right font-bold text-slate-900">
                  {currency}
                  {inv.totalAmount.toFixed(2)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <BarcodeScannerModal
        open={scannerOpen}
        title="Scan Vendor Invoice Product"
        onClose={() => setScannerOpen(false)}
        onDetected={handleBarcodeForInvoice}
      />

      <VendorItemPromptModal
        draft={promptDraft}
        currency={currency}
        onClose={() => setPromptDraft(null)}
        onConfirm={(item) => {
          setItems((prev) => [...prev, item]);
          showToast(`Added ${item.qty} × ${item.productName}`);
        }}
      />

      <QuickAddProductModal
        open={Boolean(quickAddBarcode)}
        barcode={quickAddBarcode ?? ''}
        shopId={shop?.id ?? ''}
        onClose={() => setQuickAddBarcode(null)}
        onCreated={(created) => {
          setItems((prev) => [
            ...prev,
            {
              id: crypto.randomUUID(),
              barcode: created.barcode,
              productName: created.name,
              brand: created.brand,
              category: created.category,
              unit: created.unit,
              packSize: created.packSize,
              qty: created.stockQty || 1,
              costPrice: created.costPrice,
              mrp: created.mrp,
              sellingPrice: created.sellingPrice,
              taxRate: created.taxRate,
              hsnCode: created.hsnCode,
              lineTotal: roundCurrency((created.stockQty || 1) * created.costPrice),
            },
          ]);
        }}
      />
    </div>
  );
}
