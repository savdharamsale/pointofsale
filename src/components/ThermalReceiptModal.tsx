'use client';

import { Printer, Share2, X, CheckCircle2 } from 'lucide-react';
import type { Bill, ShopProfile } from '@/types/pos';
import { markBillPrinted } from '@/lib/pos/repository';

interface ThermalReceiptModalProps {
  bill: Bill | null;
  shop: ShopProfile | null;
  onClose: () => void;
  onPrinted?: () => void;
}

export function ThermalReceiptModal({
  bill,
  shop,
  onClose,
  onPrinted,
}: ThermalReceiptModalProps) {
  if (!bill || !shop) return null;

  const currency = shop.currencySymbol || '₹';

  const handlePrint = async () => {
    await markBillPrinted(bill.id);
    onPrinted?.();
    window.print();
  };

  const handleShareText = async () => {
    const lines = [
      `*${shop.name}*`,
      shop.address,
      `Bill: ${bill.billNumber}`,
      `Date: ${new Date(bill.createdAt).toLocaleString()}`,
      bill.customerName ? `Customer: ${bill.customerName} (${bill.customerPhone ?? ''})` : '',
      '------------------------',
      ...bill.items.map(
        (i) => `${i.name} x${i.qty} = ${currency}${i.lineTotal.toFixed(2)}`,
      ),
      '------------------------',
      `Total: ${currency}${bill.grandTotal.toFixed(2)} (${bill.paymentMethod.toUpperCase()})`,
      shop.receiptFooter,
    ]
      .filter(Boolean)
      .join('\n');

    if (navigator.share) {
      await navigator.share({ title: `Receipt ${bill.billNumber}`, text: lines }).catch(() => undefined);
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(lines);
      alert('Receipt copied to clipboard for WhatsApp/SMS!');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3">
      <div className="flex max-h-[92dvh] w-full max-w-md flex-col rounded-2xl bg-white shadow-2xl">
        <div className="no-print flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <div className="flex items-center gap-2 text-emerald-700">
            <CheckCircle2 className="h-5 w-5" />
            <span className="text-sm font-semibold">Bill Saved • {bill.billNumber}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Thermal Receipt Preview (58mm / 80mm) */}
        <div className="overflow-y-auto bg-slate-100 p-4">
          <div
            id="thermal-receipt-print-area"
            className={`mx-auto bg-white p-4 font-mono text-xs text-slate-900 shadow-sm border border-dashed border-slate-300 ${
              shop.paperWidthMm === 80 ? 'max-w-[320px]' : 'max-w-[240px]'
            }`}
          >
            <div className="text-center border-b border-dashed border-slate-400 pb-2">
              <div className="text-sm font-bold uppercase">{shop.name}</div>
              {shop.address && <div className="text-[10px]">{shop.address}</div>}
              {shop.phone && <div className="text-[10px]">Ph: {shop.phone}</div>}
              {shop.gstin && <div className="text-[10px]">GSTIN: {shop.gstin}</div>}
            </div>

            <div className="border-b border-dashed border-slate-400 py-1.5 text-[10px] space-y-0.5">
              <div className="flex justify-between">
                <span>Bill No:</span>
                <span className="font-semibold">{bill.billNumber}</span>
              </div>
              <div className="flex justify-between">
                <span>Date:</span>
                <span>{new Date(bill.createdAt).toLocaleString()}</span>
              </div>
              {bill.customerPhone && (
                <div className="flex justify-between">
                  <span>Cust:</span>
                  <span>
                    {bill.customerName ?? 'Guest'} ({bill.customerPhone})
                  </span>
                </div>
              )}
            </div>

            <table className="w-full border-b border-dashed border-slate-400 py-1.5 text-[10px]">
              <thead>
                <tr className="border-b border-slate-300 text-left">
                  <th className="py-1">Item</th>
                  <th className="py-1 text-right">Qty</th>
                  <th className="py-1 text-right">Amt</th>
                </tr>
              </thead>
              <tbody>
                {bill.items.map((item, idx) => (
                  <tr key={`${item.productId}-${idx}`}>
                    <td className="py-0.5 pr-1">
                      <div className="font-medium leading-tight">{item.name}</div>
                      <div className="text-[9px] text-slate-500">
                        @{currency}
                        {item.unitPrice.toFixed(2)}
                        {item.taxRate > 0 ? ` (GST ${item.taxRate}%)` : ''}
                      </div>
                    </td>
                    <td className="py-0.5 text-right align-top">{item.qty}</td>
                    <td className="py-0.5 text-right align-top font-medium">
                      {item.lineTotal.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="border-b border-dashed border-slate-400 py-1.5 text-[10px] space-y-0.5">
              <div className="flex justify-between">
                <span>Taxable Subtotal</span>
                <span>
                  {currency}
                  {bill.subtotal.toFixed(2)}
                </span>
              </div>
              {bill.discountTotal > 0 && (
                <div className="flex justify-between">
                  <span>Discount</span>
                  <span>
                    -{currency}
                    {bill.discountTotal.toFixed(2)}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span>GST Tax</span>
                <span>
                  {currency}
                  {bill.taxTotal.toFixed(2)}
                </span>
              </div>
              {bill.roundOff !== 0 && (
                <div className="flex justify-between">
                  <span>Round Off</span>
                  <span>{bill.roundOff.toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-300 pt-1 text-xs font-bold">
                <span>GRAND TOTAL</span>
                <span>
                  {currency}
                  {bill.grandTotal.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between text-[10px]">
                <span>Paid via {bill.paymentMethod.toUpperCase()}</span>
                {bill.changeDue !== undefined && bill.changeDue > 0 && (
                  <span>
                    Change: {currency}
                    {bill.changeDue.toFixed(2)}
                  </span>
                )}
              </div>
            </div>

            <div className="pt-2 text-center text-[10px] text-slate-600">
              <p>{shop.receiptFooter}</p>
              <p className="mt-1 text-[9px]">Powered by ShopPulse Mobile POS</p>
            </div>
          </div>
        </div>

        {/* Print / Share Actions */}
        <div className="no-print flex gap-2 border-t border-slate-100 p-3">
          <button
            type="button"
            onClick={handleShareText}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Share2 className="h-4 w-4" />
            Share
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
          >
            <Printer className="h-4 w-4" />
            Print Bill
          </button>
        </div>
      </div>
    </div>
  );
}
