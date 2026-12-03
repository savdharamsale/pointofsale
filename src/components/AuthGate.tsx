'use client';

import { useState } from 'react';
import { Delete, KeyRound, Mail, ShieldCheck, UserPlus } from 'lucide-react';
import {
  createAppUser,
  loginWithGmailAndPin,
  loginWithPin,
  setActiveSessionUser,
  startGoogleOAuthLogin,
} from '@/lib/auth/user-auth';
import type { AppUser, UserRole } from '@/types/pos';

interface AuthGateProps {
  shopId: string;
  shopName: string;
  onAuthenticated: (user: AppUser) => void;
}

export function AuthGate({ shopId, shopName, onAuthenticated }: AuthGateProps) {
  const [mode, setMode] = useState<'pin' | 'gmail' | 'create'>('pin');
  const [pin, setPin] = useState('');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<UserRole>('cashier');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handlePinDigit = (digit: string) => {
    setError(null);
    if (pin.length >= 6) return;
    const next = pin + digit;
    setPin(next);
    if (next.length === 4 && mode === 'pin') {
      void attemptPinLogin(next);
    }
  };

  const attemptPinLogin = async (candidatePin: string) => {
    setLoading(true);
    setError(null);
    try {
      const user = await loginWithPin(candidatePin);
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid PIN');
      setPin('');
    } finally {
      setLoading(false);
    }
  };

  const handleGmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const user = await loginWithGmailAndPin(email, pin);
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gmail login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleOAuth = async () => {
    setError(null);
    setInfo(null);
    try {
      const res = await startGoogleOAuthLogin();
      if (!res.redirected && res.message) {
        setInfo(res.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed');
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const created = await createAppUser({
        shopId,
        name,
        email,
        pin,
        role,
        authProvider: 'pin',
      });
      setActiveSessionUser(created);
      onAuthenticated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create user');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-slate-900 px-4 py-6 text-slate-900">
      <div className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl space-y-4">
        <div className="text-center space-y-1">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500 text-slate-950">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">{shopName}</h1>
          <p className="text-xs text-slate-500">Sign in with PIN or Gmail to open POS</p>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-3 rounded-xl bg-slate-100 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode('pin');
              setPin('');
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1 rounded-lg py-2 ${
              mode === 'pin' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            PIN
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('gmail');
              setPin('');
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1 rounded-lg py-2 ${
              mode === 'gmail' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <Mail className="h-3.5 w-3.5" />
            Gmail
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('create');
              setPin('');
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1 rounded-lg py-2 ${
              mode === 'create' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            New User
          </button>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}
        {info && (
          <div className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
            {info}
          </div>
        )}

        {/* PIN Mode */}
        {mode === 'pin' && (
          <div className="space-y-3">
            <div className="flex justify-center gap-2 py-2">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className={`h-3.5 w-3.5 rounded-full border-2 transition ${
                    idx < pin.length
                      ? 'border-emerald-600 bg-emerald-600'
                      : 'border-slate-300 bg-white'
                  }`}
                />
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  disabled={loading}
                  onClick={() => handlePinDigit(digit)}
                  className="rounded-xl border border-slate-200 bg-slate-50 py-3 text-base font-bold text-slate-900 hover:bg-slate-100 active:scale-95"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPin('')}
                className="rounded-xl border border-slate-200 bg-white py-3 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => handlePinDigit('0')}
                className="rounded-xl border border-slate-200 bg-slate-50 py-3 text-base font-bold text-slate-900 hover:bg-slate-100 active:scale-95"
              >
                0
              </button>
              <button
                type="button"
                onClick={() => setPin((p) => p.slice(0, -1))}
                className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-3 text-slate-600 hover:bg-slate-50"
                aria-label="Backspace"
              >
                <Delete className="h-5 w-5" />
              </button>
            </div>

            <button
              type="button"
              disabled={loading || pin.length < 4}
              onClick={() => void attemptPinLogin(pin)}
              className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {loading ? 'Unlocking...' : 'Unlock POS'}
            </button>

            <p className="text-center text-[11px] text-slate-400">
              Default Owner PIN: <span className="font-mono font-semibold text-slate-600">1234</span> • Build v1.2
            </p>
          </div>
        )}

        {/* Gmail Mode */}
        {mode === 'gmail' && (
          <div className="space-y-3">
            <button
              type="button"
              onClick={handleGoogleOAuth}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Mail className="h-4 w-4 text-rose-500" />
              Continue with Google (Gmail)
            </button>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-200" />
              <span className="mx-2 text-[10px] uppercase text-slate-400">or Gmail + PIN</span>
              <div className="flex-grow border-t border-slate-200" />
            </div>

            <form onSubmit={handleGmailSubmit} className="space-y-2.5">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="yourname@gmail.com"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                required
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                placeholder="4-6 digit PIN"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
              >
                {loading ? 'Signing in...' : 'Sign In with Gmail'}
              </button>
            </form>
          </div>
        )}

        {/* Create User Mode */}
        {mode === 'create' && (
          <form onSubmit={handleCreateUser} className="space-y-2.5">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Full Name *"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Gmail address (e.g. rahul@gmail.com) *"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                required
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                placeholder="PIN (4-6 digits) *"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="cashier">Cashier</option>
                <option value="manager">Manager</option>
                <option value="owner">Owner</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              {loading ? 'Creating...' : 'Create User & Sign In'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
