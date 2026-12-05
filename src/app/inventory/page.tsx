'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Database,
  Download,
  Package,
  Pencil,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { BarcodeScannerModal } from '@/components/BarcodeScannerModal';
import { QuickAddProductModal } from '@/components/QuickAddProductModal';
import { ensureSeededDatabase, getLocalDb } from '@/lib/db/local-db';
import { downloadCsvFile, inventoryToCsv } from '@/lib/pos/export-csv';
import {
  addMasterProductToShopInventory,
  adjustProductStock,
  lookupBarcode,
  updateShopProduct,
} from '@/lib/pos/repository';
import type { MasterProduct, ShopProduct, ShopProfile, UnitType } from '@/types/pos';

export default function InventoryPage() {
  const [shop, setShop] = useState<ShopProfile | null>(null);
  const [tab, setTab] = useState<'shop' | 'master'>('shop');
  const [products, setProducts] = useState<ShopProduct[]>([]);
  const [masterCatalog, setMasterCatalog] = useState<MasterProduct[]>([]);
  const [search, setSearch] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [quickAddBarcode, setQuickAddBarcode] = useState<string | null>(null);
  const [editingProduct, setEditingProduct] = useState<ShopProduct | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3000);
  }, []);

  const loadData = useCallback(async () => {
    const profile = await ensureSeededDatabase();
    setShop(profile);
    const db = await getLocalDb();
    const [prods, masters] = await Promise.all([
      db.getAllFromIndex('products', 'by-shop', profile.id),
      db.getAll('master_products'),
    ]);
    setProducts(prods.sort((a, b) => a.name.localeCompare(b.name)));
    setMasterCatalog(masters.sort((a, b) => a.name.localeCompare(b.name)));
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleBarcodeDetected = async (barcode: string) => {
    if (!shop) return;
    const res = await lookupBarcode(barcode);
    if (res.source === 'shop_inventory' && res.shopProduct) {
      setTab('shop');
      setSearch(res.shopProduct.barcode);
      showToast(`Found in inventory: ${res.shopProduct.name}`);
      return;
    }
    if ((res.source === 'master_local' || res.source === 'master_cloud') && res.masterProduct) {
      const added = await addMasterProductToShopInventory(res.masterProduct, shop.id, 0);
      await loadData();
      setTab('shop');
      setSearch(added.barcode);
      showToast(`Imported from Master Catalog: ${added.name}`);
      return;
    }
    setQuickAddBarcode(barcode);
  };

  const handleAdjustStock = async (prod: ShopProduct, delta: number) => {
    if (!shop) return;
    await adjustProductStock(prod.id, Math.max(0, prod.stockQty + delta), shop.id);
    await loadData();
  };

  const filteredShop = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.barcode.includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q),
    );
  }, [products, search]);

  const filteredMaster = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return masterCatalog;
    return masterCatalog.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.barcode.includes(q) ||
        m.brand.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q),
    );
  }, [masterCatalog, search]);

  const existingBarcodes = useMemo(() => new Set(products.map((p) => p.barcode)), [products]);
  const currency = shop?.currencySymbol ?? '₹';

  return (
    <div className="space-y-3">
      {toast && (
        <div className="fixed top-14 left-1/2 z-40 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-lg">
          {toast}
        </div>
      )}

      {/* Header & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setTab('shop')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === 'shop' ? 'bg-slate-900 text-white' : 'text-slate-600'
            }`}
          >
            <Package className="h-3.5 w-3.5" />
            Shop Stock ({products.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('master')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === 'master' ? 'bg-slate-900 text-white' : 'text-slate-600'
            }`}
          >
            <Database className="h-3.5 w-3.5" />
            Master Catalog ({masterCatalog.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => downloadCsvFile('shoppulse-inventory.csv', inventoryToCsv(products))}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700"
          >
            <Camera className="h-4 w-4" />
            Scan Barcode
          </button>
        </div>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={
            tab === 'shop'
              ? 'Search shop inventory by name, barcode, category...'
              : 'Search known products in Master Catalog...'
          }
          className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm focus:border-emerald-500 focus:outline-none"
        />
      </div>

      {/* Shop Inventory List */}
      {tab === 'shop' && (
        <div className="space-y-2">
          {filteredShop.map((p) => {
            const isLow = p.stockQty <= p.lowStockThreshold;
            return (
              <div
                key={p.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold text-slate-900">{p.name}</span>
                    {isLow && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                        <AlertTriangle className="h-3 w-3" />
                        Low
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    {p.brand} • {p.packSize} • Barcode: {p.barcode}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-2 text-xs">
                    <span className="font-semibold text-slate-900">
                      Sell: {currency}
                      {p.sellingPrice.toFixed(2)}
                    </span>
                    <span className="text-slate-500">
                      Cost: {currency}
                      {p.costPrice.toFixed(2)}
                    </span>
                    <span className="text-slate-500">MRP: {currency}{p.mrp.toFixed(2)}</span>
                    <span className="text-slate-500">GST: {p.taxRate}%</span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setEditingProduct(p)}
                    title="Edit product details"
                    className="h-8 w-8 flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAdjustStock(p, -1)}
                    className="h-8 w-8 rounded-lg border border-slate-200 bg-slate-50 text-sm font-bold text-slate-700 hover:bg-slate-100"
                  >
                    -
                  </button>
                  <div className="min-w-12 text-center">
                    <div className="text-sm font-bold text-slate-900">{p.stockQty}</div>
                    <div className="text-[10px] text-slate-500">{p.unit}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAdjustStock(p, 1)}
                    className="h-8 w-8 rounded-lg border border-slate-200 bg-slate-50 text-sm font-bold text-slate-700 hover:bg-slate-100"
                  >
                    +
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Master Product Catalog */}
      {tab === 'master' && (
        <div className="space-y-2">
          {filteredMaster.map((m) => {
            const inShop = existingBarcodes.has(m.barcode);
            return (
              <div
                key={m.barcode}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-slate-900">{m.name}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    {m.brand} • {m.category} • {m.packSize} • {m.barcode}
                  </div>
                  <div className="mt-1 text-xs text-slate-600">
                    MRP {currency}
                    {m.mrp} • Default Sell {currency}
                    {m.defaultSellingPrice} • GST {m.taxRate}%
                  </div>
                </div>

                {inShop ? (
                  <span className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700">
                    In Shop
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={async () => {
                      if (!shop) return;
                      await addMasterProductToShopInventory(m, shop.id, 0);
                      await loadData();
                      showToast(`Added ${m.name} to Shop Inventory`);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <BarcodeScannerModal
        open={scannerOpen}
        title="Scan Product for Inventory"
        onClose={() => setScannerOpen(false)}
        onDetected={handleBarcodeDetected}
      />

      <QuickAddProductModal
        open={Boolean(quickAddBarcode)}
        barcode={quickAddBarcode ?? ''}
        shopId={shop?.id ?? ''}
        onClose={() => setQuickAddBarcode(null)}
        onCreated={async (created) => {
          await loadData();
          showToast(`Added ${created.name}`);
        }}
      />

      {editingProduct && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 sm:items-center sm:p-4">
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-4 shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Edit Product Details</h3>
                <p className="text-[11px] text-slate-500">Barcode: {editingProduct.barcode}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await updateShopProduct(editingProduct);
                setEditingProduct(null);
                await loadData();
                showToast(`Updated ${editingProduct.name}`);
              }}
              className="mt-3 space-y-2.5 text-xs"
            >
              <div>
                <label className="block font-medium text-slate-700">Product Name</label>
                <input
                  type="text"
                  required
                  value={editingProduct.name}
                  onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium text-slate-700">Brand</label>
                  <input
                    type="text"
                    value={editingProduct.brand}
                    onChange={(e) => setEditingProduct({ ...editingProduct, brand: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700">Category</label>
                  <input
                    type="text"
                    value={editingProduct.category}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, category: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium text-slate-700">Pack Size</label>
                  <input
                    type="text"
                    value={editingProduct.packSize}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, packSize: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700">Unit</label>
                  <select
                    value={editingProduct.unit}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, unit: e.target.value as UnitType })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                  >
                    {(['pcs', 'pack', 'kg', 'g', 'L', 'ml', 'box', 'dozen'] as const).map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-medium text-slate-700">MRP</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingProduct.mrp}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, mrp: Number(e.target.value) })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700">Sell Price</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingProduct.sellingPrice}
                    onChange={(e) =>
                      setEditingProduct({
                        ...editingProduct,
                        sellingPrice: Number(e.target.value),
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700">Cost Price</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingProduct.costPrice}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, costPrice: Number(e.target.value) })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium text-slate-700">GST %</label>
                  <input
                    type="number"
                    value={editingProduct.taxRate}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, taxRate: Number(e.target.value) })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700">Low Stock Alert</label>
                  <input
                    type="number"
                    value={editingProduct.lowStockThreshold}
                    onChange={(e) =>
                      setEditingProduct({
                        ...editingProduct,
                        lowStockThreshold: Number(e.target.value),
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                Save Product Changes
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
