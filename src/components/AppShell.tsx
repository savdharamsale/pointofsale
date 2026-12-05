'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, useCallback } from 'react';
import {
  BarChart3,
  Building2,
  Cloud,
  CloudOff,
  FileSpreadsheet,
  Lock,
  Package,
  RefreshCw,
  ShoppingCart,
  Store,
  Users,
} from 'lucide-react';
import { AuthGate } from '@/components/AuthGate';
import { getActiveSessionUser, setActiveSessionUser } from '@/lib/auth/user-auth';
import { ensureSeededDatabase } from '@/lib/db/local-db';
import { getPendingSyncCount, runCloudSync } from '@/lib/sync/sync-engine';
import type { AppUser, ShopProfile } from '@/types/pos';

const NAV_ITEMS = [
  { href: '/', label: 'Bill', icon: ShoppingCart },
  { href: '/inventory', label: 'Inventory', icon: Package },
  { href: '/vendors', label: 'Vendors', icon: FileSpreadsheet },
  { href: '/customers', label: 'Customers', icon: Users },
  { href: '/analytics', label: 'Analytics', icon: BarChart3 },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [shop, setShop] = useState<ShopProfile | null>(null);
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [pendingSync, setPendingSync] = useState(0);
  const [syncing, setSyncing] = useState(false);

  const refreshStatus = useCallback(async () => {
    try {
      const profile = await ensureSeededDatabase();
      setShop(profile);
      setCurrentUser(getActiveSessionUser());
      setAuthChecked(true);
      const count = await getPendingSyncCount();
      setPendingSync(count);
    } catch {
      setAuthChecked(true);
    }
  }, []);

  useEffect(() => {
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    refreshStatus().then(() => {
      if (typeof navigator === 'undefined' || navigator.onLine) {
        void handleSync();
      }
    });

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }

    const handleOnline = () => {
      setIsOnline(true);
      void handleSync();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    const interval = setInterval(refreshStatus, 5000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshStatus]);

  const handleSync = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      await runCloudSync();
      const count = await getPendingSyncCount();
      setPendingSync(count);
    } finally {
      setSyncing(false);
    }
  };

  const handleLock = () => {
    setActiveSessionUser(null);
    setCurrentUser(null);
  };

  if (authChecked && !currentUser) {
    return (
      <AuthGate
        shopId={shop?.id ?? '00000000-0000-4000-8000-000000000001'}
        shopName={shop?.name ?? 'ShopPulse Mobile POS'}
        onAuthenticated={(user) => setCurrentUser(user)}
      />
    );
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-4xl flex-col bg-slate-50 pb-20 md:pb-6">
      {/* Top Bar */}
      <header className="no-print sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-slate-900 px-3 py-2.5 text-white shadow-sm">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-slate-950 font-bold">
            <Store className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold leading-tight">
              {shop?.name ?? 'ShopPulse Mobile POS'}
            </h1>
            <p className="text-[11px] text-slate-300 leading-tight">
              Local-First Mobile POS • {shop?.gstin ? `GST: ${shop.gstin}` : 'Retail SaaS'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium ${
              isOnline ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
            }`}
          >
            {isOnline ? <Cloud className="h-3.5 w-3.5" /> : <CloudOff className="h-3.5 w-3.5" />}
            {isOnline ? 'Online' : 'Offline'}
          </span>

          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            title="Sync local records to cloud"
            className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700 active:scale-95 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{pendingSync > 0 ? `${pendingSync} queued` : 'Synced'}</span>
          </button>

          <Link
            href="/admin"
            title="SaaS Admin: Create & Switch Stores"
            className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            <Building2 className="h-3.5 w-3.5 text-amber-400" />
            <span className="hidden sm:inline">Stores</span>
          </Link>

          {currentUser && (
            <button
              type="button"
              onClick={handleLock}
              title={`Signed in as ${currentUser.name} (${currentUser.role}) — Tap to lock`}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              <Lock className="h-3.5 w-3.5 text-emerald-400" />
              <span className="hidden sm:inline">{currentUser.name.split(' ')[0]}</span>
            </button>
          )}
        </div>
      </header>

      {/* Desktop Top Nav */}
      <nav className="no-print hidden border-b border-slate-200 bg-white px-4 py-2 md:flex md:gap-2">
        {NAV_ITEMS.map((item) => {
          const active = pathname === item.href;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      {/* Main Content */}
      <main className="flex-1 px-3 py-3 md:px-4 md:py-4">{children}</main>

      {/* Mobile Bottom Navigation */}
      <nav className="no-print fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur md:hidden">
        <div className="mx-auto grid max-w-4xl grid-cols-5">
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium ${
                  active ? 'text-emerald-600' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className={`h-5 w-5 ${active ? 'stroke-[2.5]' : ''}`} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
