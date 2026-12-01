'use client';

import { AlertCircle, RotateCcw } from 'lucide-react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center p-6 text-center">
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 max-w-sm w-full space-y-3">
        <AlertCircle className="mx-auto h-8 w-8 text-rose-600" />
        <h2 className="text-base font-bold text-slate-900">Something went wrong</h2>
        <p className="text-xs text-slate-600">
          {error.message || 'An unexpected error occurred. Your local POS data is safe in IndexedDB.'}
        </p>
        <button
          type="button"
          onClick={reset}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reload Screen
        </button>
      </div>
    </div>
  );
}
