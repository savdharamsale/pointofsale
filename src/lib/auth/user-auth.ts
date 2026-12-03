import { createClient } from '@supabase/supabase-js';
import { enqueueSync, ensureSeededDatabase, getLocalDb } from '@/lib/db/local-db';
import type { AppUser, UserRole } from '@/types/pos';

const SESSION_KEY = 'shoppulse_active_user_v1';

export function validatePin(pin: string): boolean {
  return /^\d{4,6}$/.test(pin.trim());
}

export function validateGmailOrEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim().toLowerCase());
}

export function getActiveSessionUser(): AppUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AppUser;
  } catch {
    return null;
  }
}

export function setActiveSessionUser(user: AppUser | null): void {
  if (typeof window === 'undefined') return;
  if (!user) {
    window.localStorage.removeItem(SESSION_KEY);
  } else {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(user));
  }
}

export async function listUsers(): Promise<AppUser[]> {
  await ensureSeededDatabase();
  const db = await getLocalDb();
  const all = await db.getAll('users');
  return all.sort((a, b) => a.name.localeCompare(b.name));
}

export async function createAppUser(input: {
  shopId: string;
  name: string;
  email: string;
  pin: string;
  role: UserRole;
  authProvider?: 'pin' | 'google';
}): Promise<AppUser> {
  const email = input.email.trim().toLowerCase();
  const pin = input.pin.trim();

  if (!input.name.trim()) {
    throw new Error('Name is required.');
  }
  if (!validateGmailOrEmail(email)) {
    throw new Error('Please enter a valid Gmail or email address.');
  }
  if (!validatePin(pin)) {
    throw new Error('PIN must be 4 to 6 digits.');
  }

  await ensureSeededDatabase();
  const db = await getLocalDb();
  const existingByEmail = await db.getFromIndex('users', 'by-email', email);
  if (existingByEmail) {
    throw new Error('A user with this Gmail/email already exists.');
  }

  const now = new Date().toISOString();
  const user: AppUser = {
    id: crypto.randomUUID(),
    shopId: input.shopId,
    name: input.name.trim(),
    email,
    pin,
    role: input.role,
    authProvider: input.authProvider ?? 'pin',
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };

  await db.put('users', user);
  await enqueueSync('app_user', user.id, user);
  return user;
}

export async function loginWithPin(pin: string): Promise<AppUser> {
  const cleanPin = pin.trim();
  if (!validatePin(cleanPin)) {
    throw new Error('Enter a 4 to 6 digit PIN.');
  }

  let active: AppUser | undefined;
  let shopId = '00000000-0000-4000-8000-000000000001';
  let ownerName = 'Shop Owner';

  try {
    const profile = await ensureSeededDatabase();
    shopId = profile.id;
    ownerName = profile.ownerName || ownerName;
    const db = await getLocalDb();
    const allUsers = await db.getAll('users');
    active = allUsers.find((u) => u.pin === cleanPin && u.isActive);

    if (!active && cleanPin === '1234' && allUsers.length === 0) {
      const now = new Date().toISOString();
      const fallbackOwner: AppUser = {
        id: 'user-owner-1',
        shopId,
        name: ownerName,
        email: 'owner@gmail.com',
        pin: '1234',
        role: 'owner',
        authProvider: 'pin',
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };
      await db.put('users', fallbackOwner);
      await enqueueSync('app_user', fallbackOwner.id, fallbackOwner);
      active = fallbackOwner;
    }
  } catch {
    // If IndexedDB fails (e.g. private mode or older schema conflict), allow default owner PIN 1234
    if (cleanPin === '1234') {
      const now = new Date().toISOString();
      active = {
        id: 'user-owner-1',
        shopId,
        name: ownerName,
        email: 'owner@gmail.com',
        pin: '1234',
        role: 'owner',
        authProvider: 'pin',
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };
    }
  }

  if (!active) {
    throw new Error('Invalid PIN or inactive user.');
  }

  setActiveSessionUser(active);
  return active;
}

export async function loginWithGmailAndPin(email: string, pin: string): Promise<AppUser> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanPin = pin.trim();

  if (!validateGmailOrEmail(cleanEmail)) {
    throw new Error('Enter a valid Gmail address.');
  }

  await ensureSeededDatabase();
  const db = await getLocalDb();
  const user = await db.getFromIndex('users', 'by-email', cleanEmail);
  if (!user || !user.isActive) {
    throw new Error('No active user found for this Gmail. Create a user first.');
  }
  if (user.pin !== cleanPin) {
    throw new Error('Incorrect PIN for this Gmail account.');
  }

  setActiveSessionUser(user);
  return user;
}

export async function startGoogleOAuthLogin(): Promise<{ redirected: boolean; message?: string }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key || url.includes('your-project-id')) {
    return {
      redirected: false,
      message: 'Supabase Google OAuth is not configured yet — use Gmail + PIN sign-in below.',
    };
  }

  const supabase = createClient(url, key);
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
    },
  });

  if (error) {
    throw new Error(error.message);
  }
  return { redirected: true };
}

export async function toggleUserActive(userId: string): Promise<AppUser | null> {
  const db = await getLocalDb();
  const user = await db.get('users', userId);
  if (!user) return null;
  const updated: AppUser = {
    ...user,
    isActive: !user.isActive,
    updatedAt: new Date().toISOString(),
  };
  await db.put('users', updated);
  return updated;
}
