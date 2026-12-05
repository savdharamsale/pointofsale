'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Camera,
  CreditCard,
  Minus,
  PauseCircle,
  Phone,
  PlayCircle,
  Plus,
  Printer,
  QrCode,
  Search,
  ShoppingBag,
  Trash2,
  UserCheck,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { BarcodeScannerModal } from '@/components/BarcodeScannerModal';
import { QuickAddProductModal } from '@/components/QuickAddProductModal';
import { ThermalReceiptModal } from '@/components/ThermalReceiptModal';
import { ensureSeededDatabase, getLocalDb } from '@/lib/db/local-db';
import { computeBillItem, computeBillTotals, normalizePhone } from '@/lib/pos/calculations';
import {
  addMasterProductToShopInventory,
  completeSale,
  findCustomerByPhone,
  lookupBarcode,
  removeHeldBill,
  saveHeldBill,
  upsertCustomer,
} from '@/lib/pos/repository';
import type {
  Bill,
  BillItem,
  Customer,
  HeldBill,
  PaymentMethod,
  ShopProduct,
  ShopProfile,
} from '@/types/pos';

export default function PosBillingPage() {
  const [shop, setShop] = useState<ShopProfile | null>(null);
  const [products, setProducts] = useState<ShopProduct[]>([]);
  const [heldBills, setHeldBills] = useState<HeldBill[]>([]);
  const [cart, setCart] = useState<BillItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [quickAddBarcode, setQuickAddBarcode] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Customer phone lookup state
  const [phoneInput, setPhoneInput] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [newCustomerName, setNewCustomerName] = useState('');
  const [showNewCustomerForm, setShowNewCustomerForm] = useState(false);

  // Payment & Print state
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [amountTendered, setAmountTendered] = useState('');
  const [askToPrint, setAskToPrint] = useState(true);
  const [completedBill, setCompletedBill] = useState<Bill | null>(null);
  const [lastBill, setLastBill] = useState<Bill | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3200);
  }, []);

  const loadData = useCallback(async () => {
    const profile = await ensureSeededDatabase();
    setShop(profile);
    const db = await getLocalDb();
    const [allProds, allHeld] = await Promise.all([
      db.getAllFromIndex('products', 'by-shop', profile.id),
      db.getAll('held_bills'),
    ]);
    setProducts(allProds.sort((a, b) => a.name.localeCompare(b.name)));
    setHeldBills(allHeld);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const addProductToCart = useCallback(
    (product: ShopProduct) => {
      const taxInclusive = shop?.taxInclusive ?? true;
      setCart((prev) => {
        const existingIdx = prev.findIndex((item) => item.productId === product.id);
        if (existingIdx >= 0) {
          const existing = prev[existingIdx];
          const updated = computeBillItem(
            product,
            existing.qty + 1,
            existing.discountAmount,
            taxInclusive,
          );
          return prev.map((item, idx) => (idx === existingIdx ? updated : item));
        }
        return [...prev, computeBillItem(product, 1, 0, taxInclusive)];
      });
    },
    [shop?.taxInclusive],
  );

  const handleBarcodeDetected = useCallback(
    async (rawBarcode: string) => {
      if (!shop) return;
      const clean = rawBarcode.trim();
      if (!clean) return;

      const lookup = await lookupBarcode(clean);
      if (lookup.source === 'shop_inventory' && lookup.shopProduct) {
        addProductToCart(lookup.shopProduct);
        showToast(`Added ${lookup.shopProduct.name}`);
        return;
      }

      if (
        (lookup.source === 'master_local' || lookup.source === 'master_cloud') &&
        lookup.masterProduct
      ) {
        const created = await addMasterProductToShopInventory(lookup.masterProduct, shop.id, 10);
        await loadData();
        addProductToCart(created);
        showToast(`Captured from Master Catalog: ${created.name}`);
        return;
      }

      setQuickAddBarcode(clean);
    },
    [addProductToCart, loadData, shop, showToast],
  );

  // Customer phone lookup effect
  useEffect(() => {
    const normalized = normalizePhone(phoneInput);
    if (normalized.length === 10) {
      void findCustomerByPhone(normalized).then((found) => {
        if (found) {
          setSelectedCustomer(found);
          setShowNewCustomerForm(false);
        } else {
          setSelectedCustomer(null);
          setShowNewCustomerForm(true);
        }
      });
    } else {
      setSelectedCustomer(null);
      setShowNewCustomerForm(false);
    }
  }, [phoneInput]);

  const handleQuickSaveCustomer = async () => {
    if (!shop) return;
    const normalized = normalizePhone(phoneInput);
    if (normalized.length < 10) return;
    const saved = await upsertCustomer({
      shopId: shop.id,
      phone: normalized,
      name: newCustomerName.trim() || `Customer ${normalized.slice(-4)}`,
    });
    setSelectedCustomer(saved);
    setShowNewCustomerForm(false);
    setNewCustomerName('');
    showToast(`Saved customer: ${saved.name}`);
  };

  const updateCartQty = (productId: string, delta: number) => {
    const taxInclusive = shop?.taxInclusive ?? true;
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.productId !== productId) return item;
          const nextQty = item.qty + delta;
          if (nextQty <= 0) return null;
          return computeBillItem(
            {
              id: item.productId,
              barcode: item.barcode,
              name: item.name,
              unit: item.unit,
              mrp: item.mrp,
              sellingPrice: item.unitPrice,
              costPrice: item.costPrice,
              taxRate: item.taxRate,
            },
            nextQty,
            item.discountAmount,
            taxInclusive,
          );
        })
        .filter((x): x is BillItem => x !== null),
    );
  };

  const totals = useMemo(
    () => computeBillTotals(cart, shop?.taxInclusive ?? true),
    [cart, shop?.taxInclusive],
  );

  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.category));
    const rest = Array.from(set).filter((c) => c !== 'Pet Care').sort();
    return set.has('Pet Care') ? ['All', 'Pet Care', ...rest] : ['All', ...rest];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const byCategory =
      selectedCategory === 'All'
        ? products
        : products.filter((p) => p.category === selectedCategory);

    if (!q) return byCategory;
    return byCategory.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.barcode.includes(q) ||
        p.brand.toLowerCase().includes(q),
    );
  }, [products, searchQuery, selectedCategory]);

  const handleSearchEnter = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    // If input looks like a barcode (digits >= 6), run barcode lookup
    if (/^\d{6,14}$/.test(q)) {
      await handleBarcodeDetected(q);
      setSearchQuery('');
      return;
    }
    if (filteredProducts.length === 1) {
      addProductToCart(filteredProducts[0]);
      setSearchQuery('');
    }
  };

  const handleHoldBill = async () => {
    if (cart.length === 0) return;
    const held: HeldBill = {
      id: crypto.randomUUID(),
      label: selectedCustomer?.name ?? `Bill #${heldBills.length + 1}`,
      customerPhone: selectedCustomer?.phone,
      customerName: selectedCustomer?.name,
      items: cart,
      createdAt: new Date().toISOString(),
    };
    await saveHeldBill(held);
    setCart([]);
    setPhoneInput('');
    setSelectedCustomer(null);
    await loadData();
    showToast('Bill parked on hold');
  };

  const handleResumeHeld = async (held: HeldBill) => {
    setCart(held.items);
    if (held.customerPhone) {
      setPhoneInput(held.customerPhone);
    }
    await removeHeldBill(held.id);
    await loadData();
  };

  const handleCheckout = async () => {
    if (!shop || cart.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      const tendered =
        paymentMethod === 'cash' && amountTendered ? Number(amountTendered) : totals.grandTotal;
      const bill = await completeSale({
        shopProfile: shop,
        items: cart,
        paymentMethod,
        amountTendered: tendered,
        customer: selectedCustomer,
        printed: askToPrint,
      });

      setLastBill(bill);
      if (askToPrint) {
        setCompletedBill(bill);
      } else {
        showToast(`Bill ${bill.billNumber} saved!`);
      }

      setCart([]);
      setPhoneInput('');
      setSelectedCustomer(null);
      setAmountTendered('');
      await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const currency = shop?.currencySymbol ?? '₹';
  const changeDue =
    paymentMethod === 'cash' && amountTendered
      ? Math.max(0, Number(amountTendered) - totals.grandTotal)
      : 0;

  return (
    <div className="space-y-3">
      {toast && (
        <div className="no-print fixed top-14 left-1/2 z-40 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-lg">
          {toast}
        </div>
      )}

      {/* Search & Barcode Scan Bar */}
      <form onSubmit={handleSearchEnter} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Scan barcode or search product..."
            className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm shadow-sm focus:border-emerald-500 focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => setScannerOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 active:scale-95"
        >
          <Camera className="h-4 w-4" />
          <span>Scan</span>
        </button>
      </form>

      {/* Held Bills Strip */}
      {heldBills.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <span className="text-[11px] font-semibold uppercase text-slate-500 shrink-0">
            Held:
          </span>
          {heldBills.map((held) => (
            <button
              key={held.id}
              type="button"
              onClick={() => handleResumeHeld(held)}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
            >
              <PlayCircle className="h-3.5 w-3.5" />
              {held.label} ({held.items.length})
            </button>
          ))}
        </div>
      )}

      {/* Quick Tap Product Grid */}
      <div className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Quick Add ({filteredProducts.length})
          </span>
          {lastBill && !completedBill && (
            <button
              type="button"
              onClick={() => setCompletedBill(lastBill)}
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Last ({lastBill.billNumber})
            </button>
          )}
        </div>
        <div className="mb-2 flex items-center gap-1.5 overflow-x-auto pb-1">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                selectedCategory === cat
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
        <div className="grid max-h-60 grid-cols-2 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-4">
          {filteredProducts.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => addProductToCart(p)}
              className="flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50/70 p-2 text-left transition hover:border-emerald-400 hover:bg-emerald-50/50 active:scale-[0.98]"
            >
              <div>
                <div className="line-clamp-2 text-xs font-semibold text-slate-800 leading-snug">
                  {p.name}
                </div>
                <div className="mt-0.5 text-[10px] text-slate-500">
                  {p.packSize} • Stock: {p.stockQty}
                </div>
              </div>
              <div className="mt-1.5 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">
                  {currency}
                  {p.sellingPrice.toFixed(2)}
                </span>
                {p.taxRate > 0 && (
                  <span className="rounded bg-slate-200 px-1 py-0.5 text-[9px] font-medium text-slate-700">
                    {p.taxRate}% GST
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Customer Phone Lookup */}
      <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex items-center gap-2">
          <Phone className="h-4 w-4 text-slate-500 shrink-0" />
          <input
            type="tel"
            inputMode="numeric"
            maxLength={10}
            value={phoneInput}
            onChange={(e) => setPhoneInput(e.target.value.replace(/\D/g, ''))}
            placeholder="Customer phone number (10 digits)"
            className="flex-1 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          {selectedCustomer && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
              <UserCheck className="h-3.5 w-3.5" />
              {selectedCustomer.name} ({selectedCustomer.visitCount} visits)
            </span>
          )}
        </div>

        {showNewCustomerForm && (
          <div className="mt-2.5 flex items-center gap-2 border-t border-slate-100 pt-2.5">
            <UserPlus className="h-4 w-4 text-amber-600 shrink-0" />
            <input
              type="text"
              value={newCustomerName}
              onChange={(e) => setNewCustomerName(e.target.value)}
              placeholder="New customer name"
              className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleQuickSaveCustomer}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Save Customer
            </button>
          </div>
        )}
      </div>

      {/* Current Cart */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2.5">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Current Bill ({cart.reduce((s, i) => s + i.qty, 0)} items)
            </h2>
          </div>
          {cart.length > 0 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleHoldBill}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
              >
                <PauseCircle className="h-3.5 w-3.5" />
                Hold
              </button>
              <button
                type="button"
                onClick={() => setCart([])}
                className="inline-flex items-center gap-1 rounded-lg p-1.5 text-xs text-rose-600 hover:bg-rose-50"
                title="Clear cart"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {cart.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Scan a product barcode or tap a product above to start billing.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {cart.map((item) => (
              <div key={item.productId} className="flex items-center justify-between gap-2 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-slate-900">{item.name}</div>
                  <div className="text-[11px] text-slate-500">
                    {currency}
                    {item.unitPrice.toFixed(2)} / {item.unit}
                    {item.taxRate > 0 ? ` • GST ${item.taxRate}%` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50">
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.productId, -1)}
                      className="p-1.5 text-slate-600 hover:text-slate-900"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="min-w-7 text-center text-xs font-semibold">{item.qty}</span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.productId, 1)}
                      className="p-1.5 text-slate-600 hover:text-slate-900"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="w-16 text-right text-sm font-bold text-slate-900">
                    {currency}
                    {item.lineTotal.toFixed(2)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Totals & Checkout */}
        {cart.length > 0 && (
          <div className="border-t border-slate-200 bg-slate-50/80 p-3 space-y-3 rounded-b-xl">
            <div className="space-y-1 text-xs text-slate-600">
              <div className="flex justify-between">
                <span>Taxable Subtotal</span>
                <span>
                  {currency}
                  {totals.subtotal.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Total GST</span>
                <span>
                  {currency}
                  {totals.taxTotal.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between text-base font-bold text-slate-900 pt-1 border-t border-slate-200">
                <span>Grand Total</span>
                <span>
                  {currency}
                  {totals.grandTotal.toFixed(2)}
                </span>
              </div>
            </div>

            {/* Payment Method */}
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'cash', label: 'Cash', icon: Wallet },
                  { id: 'upi', label: 'UPI', icon: QrCode },
                  { id: 'card', label: 'Card', icon: CreditCard },
                  { id: 'credit', label: 'Credit', icon: UserCheck },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPaymentMethod(id)}
                  className={`flex flex-col items-center justify-center gap-1 rounded-xl border py-2 text-xs font-semibold transition ${
                    paymentMethod === id
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              ))}
            </div>

            {paymentMethod === 'cash' && (
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
                <span className="text-xs font-medium text-slate-600">Cash Received:</span>
                <input
                  type="number"
                  inputMode="decimal"
                  value={amountTendered}
                  onChange={(e) => setAmountTendered(e.target.value)}
                  placeholder={String(totals.grandTotal)}
                  className="w-24 rounded border border-slate-200 px-2 py-1 text-sm font-semibold focus:border-emerald-500 focus:outline-none"
                />
                {changeDue > 0 && (
                  <span className="ml-auto text-xs font-bold text-emerald-700">
                    Change: {currency}
                    {changeDue.toFixed(2)}
                  </span>
                )}
              </div>
            )}

            {/* Print if customer asks toggle */}
            <label className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700">
              <span className="inline-flex items-center gap-1.5">
                <Printer className="h-4 w-4 text-slate-500" />
                Print bill after checkout (if customer asks)
              </span>
              <input
                type="checkbox"
                checked={askToPrint}
                onChange={(e) => setAskToPrint(e.target.checked)}
                className="h-4 w-4 accent-emerald-600"
              />
            </label>

            <button
              type="button"
              onClick={handleCheckout}
              disabled={submitting}
              className="w-full rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 active:scale-[0.99] disabled:opacity-60"
            >
              {submitting
                ? 'Processing...'
                : `${askToPrint ? 'Complete & Print Bill' : 'Complete Bill'} • ${currency}${totals.grandTotal.toFixed(2)}`}
            </button>
          </div>
        )}
      </div>

      {/* Modals */}
      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={handleBarcodeDetected}
      />

      <QuickAddProductModal
        open={Boolean(quickAddBarcode)}
        barcode={quickAddBarcode ?? ''}
        shopId={shop?.id ?? ''}
        onClose={() => setQuickAddBarcode(null)}
        onCreated={async (product) => {
          await loadData();
          addProductToCart(product);
          showToast(`Created & added ${product.name}`);
        }}
      />

      <ThermalReceiptModal
        bill={completedBill}
        shop={shop}
        onClose={() => setCompletedBill(null)}
        onPrinted={() => void loadData()}
      />
    </div>
  );
}
