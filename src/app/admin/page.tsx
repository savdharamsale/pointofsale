'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  Building2,
  CheckCircle2,
  Cloud,
  Download,
  Plus,
  RefreshCw,
  Store,
} from 'lucide-react';
import type { StoreReportSummary } from '@/app/api/admin/stores/route';
import { ensureSeededDatabase, getActiveShopId, getLocalDb, setActiveShopId } from '@/lib/db/local-db';
import { downloadCsvFile } from '@/lib/pos/export-csv';
import { createNewStore } from '@/lib/pos/repository';
import { runCloudSync } from '@/lib/sync/sync-engine';
import type { ShopProfile } from '@/types/pos';

export default function SaasAdminPage() {
  const [activeShopId, setActiveShop] = useState<string>('');
  const [stores, setStores] = useState<StoreReportSummary[]>([]);
  const [cloudConfigured, setCloudConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // New Store Form
  const [name, setName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [gstin, setGstin] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPin, setOwnerPin] = useState('1234');
  const [paperWidthMm, setPaperWidthMm] = useState<58 | 80>(58);
  const [seedCatalog, setSeedCatalog] = useState(true);
  const [creating, setCreating] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3200);
  }, []);

  const loadStores = useCallback(async () => {
    setLoading(true);
    try {
      await ensureSeededDatabase();
      setActiveShop(getActiveShopId());

      const db = await getLocalDb();
      const [localShops, localBills, localProds, localCusts] = await Promise.all([
        db.getAll('shop_profile'),
        db.getAll('bills'),
        db.getAll('products'),
        db.getAll('customers'),
      ]);

      const localMap = new Map<string, StoreReportSummary>();
      for (const s of localShops) {
        const sBills = localBills.filter((b) => b.shopId === s.id);
        const rev = sBills.reduce((sum, b) => sum + b.grandTotal, 0);
        const cost = sBills.reduce((sum, b) => sum + b.totalCost, 0);
        const tax = sBills.reduce((sum, b) => sum + b.taxTotal, 0);

        localMap.set(s.id, {
          id: s.id,
          name: s.name,
          ownerName: s.ownerName,
          phone: s.phone,
          address: s.address,
          gstin: s.gstin,
          billsCount: sBills.length,
          totalRevenue: Math.round(rev * 100) / 100,
          grossProfit: Math.round((rev - cost) * 100) / 100,
          totalTax: Math.round(tax * 100) / 100,
          productsCount: localProds.filter((p) => p.shopId === s.id).length,
          customersCount: localCusts.filter((c) => c.shopId === s.id).length,
          source: 'local',
        });
      }

      try {
        const res = await fetch('/api/admin/stores');
        if (res.ok) {
          const data = (await res.json()) as {
            configured: boolean;
            stores: StoreReportSummary[];
          };
          setCloudConfigured(data.configured);
          for (const cs of data.stores ?? []) {
            const existing = localMap.get(cs.id);
            localMap.set(cs.id, {
              ...cs,
              // Keep whichever has higher local/cloud counts before next sync
              billsCount: Math.max(cs.billsCount, existing?.billsCount ?? 0),
              totalRevenue: Math.max(cs.totalRevenue, existing?.totalRevenue ?? 0),
              productsCount: Math.max(cs.productsCount, existing?.productsCount ?? 0),
            });
          }
        }
      } catch {
        // Offline mode: local stores remain visible
      }

      setStores(Array.from(localMap.values()));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStores();
  }, [loadStores]);

  const handleCreateStore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !ownerName.trim() || !ownerEmail.trim()) return;
    setCreating(true);
    try {
      const created: ShopProfile = await createNewStore({
        name,
        ownerName,
        phone,
        address,
        gstin,
        ownerEmail,
        ownerPin,
        paperWidthMm,
        seedStarterCatalog: seedCatalog,
      });

      setActiveShopId(created.id);
      setActiveShop(created.id);

      // Push immediately to Supabase when online
      if (typeof navigator === 'undefined' || navigator.onLine) {
        await fetch('/api/admin/stores', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(created),
        }).catch(() => undefined);
        await runCloudSync().catch(() => undefined);
      }

      setName('');
      setOwnerName('');
      setPhone('');
      setAddress('');
      setGstin('');
      setOwnerEmail('');
      setOwnerPin('1234');
      setShowCreate(false);
      await loadStores();
      showToast(`Store "${created.name}" created & activated!`);
    } finally {
      setCreating(false);
    }
  };

  const handleSwitchStore = (store: StoreReportSummary) => {
    setActiveShopId(store.id);
    setActiveShop(store.id);
    showToast(`Switched active POS store to ${store.name}`);
    window.location.href = '/';
  };

  const handleExportReport = () => {
    const header = [
      'Store ID',
      'Store Name',
      'Owner',
      'Phone',
      'GSTIN',
      'Bills',
      'Revenue',
      'Gross Profit',
      'Tax Collected',
      'Products',
      'Customers',
    ];
    const rows = stores.map((s) => [
      s.id,
      s.name,
      s.ownerName,
      s.phone,
      s.gstin ?? '',
      s.billsCount,
      s.totalRevenue.toFixed(2),
      s.grossProfit.toFixed(2),
      s.totalTax.toFixed(2),
      s.productsCount,
      s.customersCount,
    ]);
    const csv = [header, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    downloadCsvFile('shoppulse-saas-stores-report.csv', csv);
  };

  const totalRevenue = stores.reduce((s, st) => s + st.totalRevenue, 0);
  const totalProfit = stores.reduce((s, st) => s + st.grossProfit, 0);
  const totalBills = stores.reduce((s, st) => s + st.billsCount, 0);

  return (
    <div className="space-y-4">
      {toast && (
        <div className="fixed top-14 left-1/2 z-40 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-lg">
          {toast}
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">SaaS Admin • Multi-Store Console</h2>
            <p className="text-[11px] text-slate-500">
              {cloudConfigured
                ? 'Synced with Supabase Cloud Reports'
                : 'Local DB mode • Syncs to Supabase when connected'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportReport}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export Report
          </button>
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            Create Store
          </button>
        </div>
      </div>

      {/* Consolidated SaaS KPIs */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <div className="text-[11px] font-medium text-slate-500">Total Stores</div>
          <div className="mt-1 text-xl font-bold text-slate-900">{stores.length}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <div className="text-[11px] font-medium text-slate-500">SaaS Total Revenue</div>
          <div className="mt-1 text-xl font-bold text-slate-900">₹{totalRevenue.toFixed(2)}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <div className="text-[11px] font-medium text-slate-500">Total Gross Profit</div>
          <div className="mt-1 text-xl font-bold text-emerald-700">₹{totalProfit.toFixed(2)}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <div className="text-[11px] font-medium text-slate-500">Total Bills</div>
          <div className="mt-1 text-xl font-bold text-slate-900">{totalBills}</div>
        </div>
      </div>

      {/* Create New Store Form */}
      {showCreate && (
        <form
          onSubmit={handleCreateStore}
          className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm space-y-3 text-xs"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h3 className="text-sm font-bold text-slate-900">Provision New Retail / Pet Store</h3>
            <span className="text-[11px] text-emerald-700 font-medium">Multi-Tenant SaaS</span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className="block font-medium text-slate-700">Store Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Paws & Claws Pet Mart"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700">Owner Name *</label>
              <input
                type="text"
                required
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="e.g. Priya Verma"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700">Owner Gmail *</label>
              <input
                type="email"
                required
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                placeholder="priya@gmail.com"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700">Owner PIN (4-6 digits) *</label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                required
                value={ownerPin}
                onChange={(e) => setOwnerPin(e.target.value.replace(/\D/g, ''))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700">Store Phone *</label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="9876543210"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700">GSTIN (optional)</label>
              <input
                type="text"
                value={gstin}
                onChange={(e) => setGstin(e.target.value)}
                placeholder="27AABCS1429B1Z1"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className="block font-medium text-slate-700">Store Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Shop 5, MG Road"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700">Thermal Paper Width</label>
              <select
                value={paperWidthMm}
                onChange={(e) => setPaperWidthMm(Number(e.target.value) as 58 | 80)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              >
                <option value={58}>58 mm (Portable)</option>
                <option value={80}>80 mm (Counter)</option>
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2 rounded-lg bg-slate-50 p-2.5 text-slate-700">
            <input
              type="checkbox"
              checked={seedCatalog}
              onChange={(e) => setSeedCatalog(e.target.checked)}
              className="h-4 w-4 accent-emerald-600"
            />
            Pre-populate with Master Kirana & Pet Care Catalog (38 items)
          </label>

          <button
            type="submit"
            disabled={creating}
            className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {creating ? 'Creating Store...' : 'Create Store & Switch POS'}
          </button>
        </form>
      )}

      {/* Store Directory */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Store className="h-4 w-4 text-emerald-600" />
            Registered Stores ({stores.length})
          </div>
          <button
            type="button"
            onClick={() => void loadStores()}
            disabled={loading}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <div className="space-y-2.5">
          {stores.map((st) => {
            const isActive = st.id === activeShopId;
            return (
              <div
                key={st.id}
                className={`rounded-xl border p-3 transition ${
                  isActive ? 'border-emerald-400 bg-emerald-50/40' : 'border-slate-200 bg-slate-50/60'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">{st.name}</span>
                      {isActive && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" />
                          Active POS
                        </span>
                      )}
                      {st.source === 'supabase' && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                          <Cloud className="h-3 w-3" />
                          Cloud
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      Owner: {st.ownerName} • Ph: {st.phone} {st.gstin ? `• GST: ${st.gstin}` : ''}
                    </div>
                  </div>

                  {!isActive && (
                    <button
                      type="button"
                      onClick={() => handleSwitchStore(st)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      <ArrowRightLeft className="h-3.5 w-3.5" />
                      Switch to Store
                    </button>
                  )}
                </div>

                <div className="mt-2.5 grid grid-cols-4 gap-2 border-t border-slate-200/70 pt-2 text-center text-[11px]">
                  <div>
                    <div className="text-slate-500">Revenue</div>
                    <div className="font-bold text-slate-900">₹{st.totalRevenue.toFixed(0)}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Profit</div>
                    <div className="font-bold text-emerald-700">₹{st.grossProfit.toFixed(0)}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Bills</div>
                    <div className="font-bold text-slate-900">{st.billsCount}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Products</div>
                    <div className="font-bold text-slate-900">{st.productsCount}</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
