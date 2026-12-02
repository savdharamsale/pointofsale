-- Phase 1 Security Enhancement: Shop Users (Gmail + PIN Login & User Management)
CREATE TABLE IF NOT EXISTS app_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'cashier' CHECK (role IN ('owner', 'manager', 'cashier')),
  auth_provider TEXT NOT NULL DEFAULT 'pin' CHECK (auth_provider IN ('pin', 'google')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (shop_id, email)
);

CREATE INDEX IF NOT EXISTS idx_app_users_shop_email ON app_users (shop_id, email);

ALTER TABLE app_users ENABLE ROW LEVEL SECURITY;

CREATE POLICY "app_users_shop_owner" ON app_users
  FOR ALL TO authenticated
  USING (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()))
  WITH CHECK (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()));
