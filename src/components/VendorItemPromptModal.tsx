'use client';

import { useEffect, useState } from 'react';
import { PackageCheck, X } from 'lucide-react';
import { roundCurrency } from '@/lib/pos/calculations';
import type { UnitType, VendorInvoiceItem } from '@/types/pos';

export interface VendorPromptDraft {
  barcode: string;
  productName: string;
  brand: string;
  category: string;
  unit: UnitType;
  packSize: string;
  defaultCostPrice: number;
  defaultSellingPrice: number;
  defaultMrp: number;
  taxRate: number;
  hsnCode?: string;
}

interface VendorItemPromptModalProps {
  draft: VendorPromptDraft | null;
  currency: string;
  onClose: () => void;
  onConfirm: (item: VendorInvoiceItem) => void;
}

export function VendorItemPromptModal({
  draft,
  currency,
  onClose,
  onConfirm,
}: VendorItemPromptModalProps) {
  const [qty, setQty] = useState('10');
  const [costPrice, setCostPrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [mrp, setMrp] = useState('');

  useEffect(() => {
    if (draft) {
      setQty('10');
      setCostPrice(String(draft.defaultCostPrice || ''));
      setSellingPrice(String(draft.defaultSellingPrice || ''));
      setMrp(String(draft.defaultMrp || draft.defaultSellingPrice || ''));
    }
  }, [draft]);

  if (!draft) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedQty = Math.max(1, Number(qty) || 1);
    const parsedCost = Math.max(0, Number(costPrice) || 0);
    const parsedSell = Math.max(0, Number(sellingPrice) || parsedCost);
    const parsedMrp = Math.max(parsedSell, Number(mrp) || parsedSell);

    onConfirm({
      id: crypto.randomUUID(),
      barcode: draft.barcode,
      productName: draft.productName,
      brand: draft.brand,
      category: draft.category,
      unit: draft.unit,
      packSize: draft.packSize,
      qty: parsedQty,
      costPrice: parsedCost,
      mrp: parsedMrp,
      sellingPrice: parsedSell,
      taxRate: draft.taxRate,
      hsnCode: draft.hsnCode,
      lineTotal: roundCurrency(parsedQty * parsedCost),
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 sm:items-center sm:p-4">
      <div className="w-full max-w-md rounded-t-2xl bg-white p-4 shadow-2xl sm:rounded-2xl">
        <div className="flex items-start justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <PackageCheck className="h-5 w-5 text-emerald-600 shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">{draft.productName}</h3>
              <p className="text-[11px] text-slate-500">
                {draft.brand} • {draft.packSize} • Barcode: {draft.barcode}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-3 space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              How much quantity to add? ({draft.unit}) *
            </label>
            <input
              type="number"
              min="1"
              step="1"
              required
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base font-bold focus:border-emerald-500 focus:outline-none"
              autoFocus
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] font-medium text-slate-700">
                Purchase Price ({currency}) *
              </label>
              <input
                type="number"
                step="0.01"
                required
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-2.5 py-2 text-sm font-semibold focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-700">
                Selling Price ({currency}) *
              </label>
              <input
                type="number"
                step="0.01"
                required
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-2.5 py-2 text-sm font-semibold focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-700">
                MRP ({currency})
              </label>
              <input
                type="number"
                step="0.01"
                value={mrp}
                onChange={(e) => setMrp(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-2.5 py-2 text-sm font-semibold focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
          >
            Add to Purchase Invoice
          </button>
        </form>
      </div>
    </div>
  );
}
