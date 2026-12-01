'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera, ScanBarcode, X } from 'lucide-react';
import { BrowserMultiFormatReader } from '@zxing/browser';
import { MASTER_CATALOG_SEED } from '@/lib/data/master-catalog-seed';

interface BarcodeScannerModalProps {
  open: boolean;
  title?: string;
  onClose: () => void;
  onDetected: (barcode: string) => void;
}

export function BarcodeScannerModal({
  open,
  title = 'Scan Product Barcode',
  onClose,
  onDetected,
}: BarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    if (!open) return;

    let stopped = false;
    let controls: { stop: () => void } | null = null;

    async function startCamera() {
      setCameraError(null);
      setScanning(true);
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraError('Camera API unavailable in this browser. Use manual entry or quick-test barcodes below.');
          setScanning(false);
          return;
        }

        const reader = new BrowserMultiFormatReader();
        if (!videoRef.current) return;

        controls = await reader.decodeFromConstraints(
          {
            video: {
              facingMode: { ideal: 'environment' },
            },
          },
          videoRef.current,
          (result) => {
            if (result && !stopped) {
              stopped = true;
              const code = result.getText().trim();
              if (code) {
                if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
                  navigator.vibrate?.(60);
                }
                onDetected(code);
                onClose();
              }
            }
          },
        );
      } catch (err) {
        if (!stopped) {
          setCameraError(
            err instanceof Error
              ? `Camera access denied or unavailable (${err.message}). Enter barcode manually below.`
              : 'Camera unavailable. Enter barcode manually below.',
          );
          setScanning(false);
        }
      }
    }

    void startCamera();

    return () => {
      stopped = true;
      controls?.stop();
    };
  }, [open, onClose, onDetected]);

  if (!open) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    onDetected(manualCode.trim());
    setManualCode('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 p-0 sm:items-center sm:p-4">
      <div className="w-full max-w-md rounded-t-2xl bg-white p-4 shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Camera className="h-5 w-5 text-emerald-600" />
            <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            aria-label="Close scanner"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Camera Viewport */}
        <div className="relative mt-3 overflow-hidden rounded-xl bg-slate-900 aspect-[4/3]">
          <video ref={videoRef} className="h-full w-full object-cover" muted playsInline />
          {scanning && !cameraError && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-28 w-64 rounded-lg border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(15,23,42,0.35)]" />
            </div>
          )}
          {cameraError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center text-xs text-slate-200">
              <ScanBarcode className="mb-2 h-8 w-8 text-amber-400" />
              <p>{cameraError}</p>
            </div>
          )}
        </div>

        {/* Manual / Hardware Scanner Entry */}
        <form onSubmit={handleManualSubmit} className="mt-3 flex gap-2">
          <input
            type="text"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="Type or scan barcode (e.g. 8901058851228)"
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            autoFocus
          />
          <button
            type="submit"
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Add
          </button>
        </form>

        {/* Quick Demo Barcodes from Master Catalog */}
        <div className="mt-3">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 mb-1.5">
            Quick Test Barcodes (Master Catalog)
          </p>
          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
            {MASTER_CATALOG_SEED.slice(0, 6).map((item) => (
              <button
                key={item.barcode}
                type="button"
                onClick={() => {
                  onDetected(item.barcode);
                  onClose();
                }}
                className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-emerald-50 hover:border-emerald-300"
              >
                {item.name.split(' ').slice(0, 2).join(' ')} ({item.barcode.slice(-4)})
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
