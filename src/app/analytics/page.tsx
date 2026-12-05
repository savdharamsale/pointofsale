'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Cloud,
  IndianRupee,
  RefreshCw,
  Server,
  Settings,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import { createAppUser, listUsers, toggleUserActive } from '@/lib/auth/user-auth';
import { getCloudAdapter } from '@/lib/cloud';
import { ensureSeededDatabase } from '@/lib/db/local-db';
import { computeAnalyticsSnapshot, saveShopProfile } from '@/lib/pos/repository';
import { getPendingSyncCount, pullFromSupabase, runCloudSync } from '@/lib/sync/sync-engine';
import type { AnalyticsSnapshot, AppUser, ShopProfile, UserRole } from '@/types/pos';

export default function AnalyticsPage() {
  const [shop, setShop] = useState<ShopProfile | null>(null);
  const [snapshot, setSnapshot] = useState<AnalyticsSnapshot | null>(null);
  const [pendingSync, setPendingSync] = useState(0);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [editingShop, setEditingShop] = useState(false);
  const [shopName, setShopName] = useState('');
  const [shopGstin, setShopGstin] = useState('');
  const [paperWidth, setPaperWidth] = useState<58 | 80>(58);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPin, setNewUserPin] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('cashier');
  const [userError, setUserError] = useState<string | null>(null);

  const cloud = getCloudAdapter();

  const loadData = useCallback(async () => {
    const profile = await ensureSeededDatabase();
    setShop(profile);
    setShopName(profile.name);
    setShopGstin(profile.gstin ?? '');
    setPaperWidth(profile.paperWidthMm);
    const [stats, pending, allUsers] = await Promise.all([
      computeAnalyticsSnapshot(),
      getPendingSyncCount(),
      listUsers(),
    ]);
    setSnapshot(stats);
    setPendingSync(pending);
    setUsers(allUsers);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleManualSync = async () => {
    setSyncing(true);
    try {
      const res = await runCloudSync();
      setPendingSync(res.remaining);
      setSyncMessage(
        res.error
          ? res.error
          : `Synced ${res.synced} records to ${cloud.providerName.toUpperCase()}.`,
      );
    } finally {
      setSyncing(false);
    }
  };

  const handlePullCloud = async () => {
    if (!shop) return;
    setSyncing(true);
    try {
      const res = await pullFromSupabase(shop.id);
      if (res.ok) {
        await loadData();
        setSyncMessage(
          `Pulled ${res.counts.products} products, ${res.counts.customers} customers, ${res.counts.users} users from Supabase.`,
        );
      } else {
        setSyncMessage(res.error ?? 'Could not pull from Supabase');
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveShop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop) return;
    const saved = await saveShopProfile({
      ...shop,
      name: shopName.trim() || shop.name,
      gstin: shopGstin.trim() || undefined,
      paperWidthMm: paperWidth,
    });
    setShop(saved);
    setEditingShop(false);
  };

  const currency = shop?.currencySymbol ?? '₹';

  return (
    <div className="space-y-4">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <div className="text-[11px] font-medium text-slate-500">Today&apos;s Revenue</div>
          <div className="mt-1 text-lg font-bold text-slate-900">
            {currency}
            {(snapshot?.todayRevenue ?? 0).toFixed(2)}
          </div>
          <div className="text-[11px] text-emerald-600">{snapshot?.todayBills ?? 0} bills today</div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <div className="text-[11px] font-medium text-slate-500">Total Revenue</div>
          <div className="mt-1 text-lg font-bold text-slate-900">
            {currency}
            {(snapshot?.totalRevenue ?? 0).toFixed(2)}
          </div>
          <div className="text-[11px] text-slate-500">
            Avg basket: {currency}
            {(snapshot?.avgBasketSize ?? 0).toFixed(0)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <div className="text-[11px] font-medium text-slate-500">Gross Profit</div>
          <div className="mt-1 text-lg font-bold text-emerald-700">
            {currency}
            {(snapshot?.totalProfit ?? 0).toFixed(2)}
          </div>
          <div className="text-[11px] text-slate-500">
            GST: {currency}
            {(snapshot?.totalTaxCollected ?? 0).toFixed(2)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <div className="text-[11px] font-medium text-slate-500">Vendor Spend</div>
          <div className="mt-1 text-lg font-bold text-slate-900">
            {currency}
            {(snapshot?.totalVendorSpend ?? 0).toFixed(2)}
          </div>
          <div className="text-[11px] text-slate-500">From purchase invoices</div>
        </div>
      </div>

      {/* Payment Breakdown & Top Products */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-slate-900">
            <IndianRupee className="h-4 w-4 text-emerald-600" />
            Payment Method Split
          </div>
          <div className="space-y-2 text-xs">
            {(['cash', 'upi', 'card', 'credit'] as const).map((method) => (
              <div key={method} className="flex items-center justify-between">
                <span className="uppercase font-medium text-slate-600">{method}</span>
                <span className="font-bold text-slate-900">
                  {currency}
                  {(snapshot?.paymentBreakdown[method] ?? 0).toFixed(2)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-slate-900">
            <TrendingUp className="h-4 w-4 text-emerald-600" />
            Top Selling Products
          </div>
          {snapshot?.topProducts.length ? (
            <div className="space-y-2 text-xs">
              {snapshot.topProducts.map((tp) => (
                <div key={tp.barcode} className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-slate-700">
                    {tp.name} ({tp.qtySold})
                  </span>
                  <span className="font-bold text-slate-900 shrink-0">
                    {currency}
                    {tp.revenue.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500">Complete a sale to see top products.</p>
          )}
        </div>
      </div>

      {/* Low Stock Alerts */}
      {snapshot && snapshot.lowStockProducts.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-amber-900">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            Low Stock Alerts ({snapshot.lowStockProducts.length})
          </div>
          <div className="space-y-1 text-xs text-amber-800">
            {snapshot.lowStockProducts.map((p) => (
              <div key={p.id} className="flex justify-between">
                <span>{p.name}</span>
                <span className="font-bold">
                  {p.stockQty} {p.unit} left
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Cloud Sync & AWS Migration Status */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cloud className="h-5 w-5 text-emerald-600" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Cloud Analytics Sync ({cloud.providerName.toUpperCase()})
              </h3>
              <p className="text-[11px] text-slate-500">
                {cloud.isConfigured()
                  ? 'Connected — local transactions sync automatically when online.'
                  : 'Local-first mode active. Add Supabase or AWS env vars to enable cloud sync.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePullCloud}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Pull
            </button>
            <button
              type="button"
              onClick={handleManualSync}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              Sync ({pendingSync})
            </button>
          </div>
        </div>

        {syncMessage && (
          <div className="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-700">
            {syncMessage}
          </div>
        )}

        <div className="flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-[11px] text-slate-600">
          <Server className="h-4 w-4 shrink-0 text-slate-500 mt-0.5" />
          <div>
            <strong>Phase 1 (Supabase + Vercel) → Phase 2 (AWS):</strong> Standard PostgreSQL
            schema (`supabase/migrations/001_initial_schema.sql`) and `CloudBackendAdapter` allow
            switching from Supabase to AWS RDS + API Gateway via `NEXT_PUBLIC_CLOUD_PROVIDER=aws`.
          </div>
        </div>
      </div>

      {/* Shop & Receipt Settings */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Settings className="h-4 w-4 text-slate-600" />
            Shop & Thermal Printer Settings
          </div>
          <button
            type="button"
            onClick={() => setEditingShop((s) => !s)}
            className="text-xs font-semibold text-emerald-700 hover:underline"
          >
            {editingShop ? 'Cancel' : 'Edit'}
          </button>
        </div>

        {editingShop ? (
          <form onSubmit={handleSaveShop} className="mt-3 space-y-2.5 text-xs">
            <div>
              <label className="block font-medium text-slate-700">Shop Name</label>
              <input
                type="text"
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium text-slate-700">GSTIN</label>
                <input
                  type="text"
                  value={shopGstin}
                  onChange={(e) => setShopGstin(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700">Thermal Paper Width</label>
                <select
                  value={paperWidth}
                  onChange={(e) => setPaperWidth(Number(e.target.value) as 58 | 80)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                >
                  <option value={58}>58 mm (Portable)</option>
                  <option value={80}>80 mm (Counter)</option>
                </select>
              </div>
            </div>
            <button
              type="submit"
              className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white"
            >
              Save Settings
            </button>
          </form>
        ) : (
          <div className="mt-2 text-xs text-slate-600">
            {shop?.name} • GSTIN: {shop?.gstin ?? 'Not set'} • Thermal Receipt: {shop?.paperWidthMm}mm
          </div>
        )}
      </div>

      {/* Staff & User Management (Gmail + PIN) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Users className="h-4 w-4 text-emerald-600" />
          Staff & User Accounts ({users.length})
        </div>

        {userError && (
          <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{userError}</div>
        )}

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!shop) return;
            setUserError(null);
            try {
              await createAppUser({
                shopId: shop.id,
                name: newUserName,
                email: newUserEmail,
                pin: newUserPin,
                role: newUserRole,
              });
              setNewUserName('');
              setNewUserEmail('');
              setNewUserPin('');
              await loadData();
            } catch (err) {
              setUserError(err instanceof Error ? err.message : 'Failed to create user');
            }
          }}
          className="grid grid-cols-1 gap-2 sm:grid-cols-5 text-xs"
        >
          <input
            type="text"
            required
            value={newUserName}
            onChange={(e) => setNewUserName(e.target.value)}
            placeholder="Name *"
            className="rounded-lg border border-slate-300 px-2.5 py-2"
          />
          <input
            type="email"
            required
            value={newUserEmail}
            onChange={(e) => setNewUserEmail(e.target.value)}
            placeholder="Gmail *"
            className="rounded-lg border border-slate-300 px-2.5 py-2"
          />
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            required
            value={newUserPin}
            onChange={(e) => setNewUserPin(e.target.value.replace(/\D/g, ''))}
            placeholder="PIN (4-6 digits) *"
            className="rounded-lg border border-slate-300 px-2.5 py-2"
          />
          <select
            value={newUserRole}
            onChange={(e) => setNewUserRole(e.target.value as UserRole)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2"
          >
            <option value="cashier">Cashier</option>
            <option value="manager">Manager</option>
            <option value="owner">Owner</option>
          </select>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 py-2 font-semibold text-white hover:bg-slate-800"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Add User
          </button>
        </form>

        <div className="divide-y divide-slate-100 text-xs">
          {users.map((u) => (
            <div key={u.id} className="flex items-center justify-between py-2">
              <div>
                <div className="font-semibold text-slate-900">
                  {u.name}{' '}
                  <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] uppercase text-slate-600">
                    {u.role}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500">{u.email}</div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await toggleUserActive(u.id);
                  await loadData();
                }}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                  u.isActive
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                {u.isActive ? 'Active' : 'Disabled'}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
