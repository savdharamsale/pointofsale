'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Phone, Printer, Receipt, Search, Users } from 'lucide-react';
import { ThermalReceiptModal } from '@/components/ThermalReceiptModal';
import { ensureSeededDatabase, getLocalDb } from '@/lib/db/local-db';
import { billsToCsv, downloadCsvFile } from '@/lib/pos/export-csv';
import { settleCustomerCredit } from '@/lib/pos/repository';
import type { Bill, Customer, ShopProfile } from '@/types/pos';

export default function CustomersAndBillsPage() {
  const [shop, setShop] = useState<ShopProfile | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'customers' | 'bills'>('customers');
  const [selectedBill, setSelectedBill] = useState<Bill | null>(null);

  const loadData = useCallback(async () => {
    const profile = await ensureSeededDatabase();
    setShop(profile);
    const db = await getLocalDb();
    const [allCust, allBills] = await Promise.all([
      db.getAllFromIndex('customers', 'by-shop', profile.id),
      db.getAllFromIndex('bills', 'by-shop', profile.id),
    ]);
    setCustomers(allCust.sort((a, b) => b.totalSpent - a.totalSpent));
    setBills(allBills.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) => c.phone.includes(q) || c.name.toLowerCase().includes(q),
    );
  }, [customers, search]);

  const filteredBills = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return bills;
    return bills.filter(
      (b) =>
        b.billNumber.toLowerCase().includes(q) ||
        (b.customerPhone ?? '').includes(q) ||
        (b.customerName ?? '').toLowerCase().includes(q),
    );
  }, [bills, search]);

  const currency = shop?.currencySymbol ?? '₹';

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setTab('customers')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === 'customers' ? 'bg-slate-900 text-white' : 'text-slate-600'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Customers ({customers.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('bills')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === 'bills' ? 'bg-slate-900 text-white' : 'text-slate-600'
            }`}
          >
            <Receipt className="h-3.5 w-3.5" />
            Bills History ({bills.length})
          </button>
        </div>

        {tab === 'bills' && bills.length > 0 && (
          <button
            type="button"
            onClick={() => downloadCsvFile('shoppulse-bills.csv', billsToCsv(bills))}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        )}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={
            tab === 'customers'
              ? 'Search customer by phone number or name...'
              : 'Search bills by bill #, phone, or customer name...'
          }
          className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm focus:border-emerald-500 focus:outline-none"
        />
      </div>

      {tab === 'customers' && (
        <div className="space-y-2">
          {filteredCustomers.map((c) => (
            <div
              key={c.id}
              className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3 shadow-sm"
            >
              <div>
                <div className="text-sm font-semibold text-slate-900">{c.name}</div>
                <div className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                  <Phone className="h-3 w-3" />
                  {c.phone} • {c.visitCount} visits • {c.loyaltyPoints} pts
                </div>
              </div>
              <div className="text-right">
                <div className="text-sm font-bold text-slate-900">
                  {currency}
                  {c.totalSpent.toFixed(2)}
                </div>
                {c.creditBalance > 0 && (
                  <div className="mt-0.5 flex items-center justify-end gap-2">
                    <span className="text-[11px] font-semibold text-rose-600">
                      Due: {currency}
                      {c.creditBalance.toFixed(2)}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await settleCustomerCredit(c.id, c.creditBalance);
                        await loadData();
                      }}
                      className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-100"
                    >
                      Settle
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'bills' && (
        <div className="space-y-2">
          {filteredBills.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
              No bills recorded yet. Complete a sale on the Bill tab to see it here.
            </div>
          ) : (
            filteredBills.map((b) => (
              <div
                key={b.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-900">{b.billNumber}</div>
                  <div className="text-[11px] text-slate-500">
                    {new Date(b.createdAt).toLocaleString()} • {b.items.length} items •{' '}
                    {b.paymentMethod.toUpperCase()}
                  </div>
                  {b.customerPhone && (
                    <div className="text-[11px] text-emerald-700">
                      {b.customerName} ({b.customerPhone})
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <div className="text-right font-bold text-slate-900 text-sm">
                    {currency}
                    {b.grandTotal.toFixed(2)}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedBill(b)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Print
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      <ThermalReceiptModal
        bill={selectedBill}
        shop={shop}
        onClose={() => setSelectedBill(null)}
        onPrinted={() => void loadData()}
      />
    </div>
  );
}
