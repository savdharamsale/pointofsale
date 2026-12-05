-- ShopPulse Mobile POS - Combined Idempotent Supabase Setup Script
-- Paste and run this entire script once in your Supabase SQL Editor.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Shops (Multi-tenant SaaS root)
CREATE TABLE IF NOT EXISTS shops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT DEFAULT '',
  gstin TEXT,
  currency_symbol TEXT NOT NULL DEFAULT '₹',
  tax_inclusive BOOLEAN NOT NULL DEFAULT true,
  receipt_footer TEXT DEFAULT 'Thank you for shopping with us!',
  paper_width_mm SMALLINT NOT NULL DEFAULT 58 CHECK (paper_width_mm IN (58, 80)),
  owner_user_id UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE shops ADD COLUMN IF NOT EXISTS owner_user_id UUID REFERENCES auth.users(id);
CREATE INDEX IF NOT EXISTS idx_shops_owner ON shops (owner_user_id);

-- 2. Global Master Product Catalog (Known products indexed by barcode)
CREATE TABLE IF NOT EXISTS master_products (
  barcode TEXT PRIMARY KEY,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'General',
  unit TEXT NOT NULL DEFAULT 'pcs',
  pack_size TEXT NOT NULL DEFAULT '1 pc',
  mrp NUMERIC(12, 2) NOT NULL DEFAULT 0,
  default_selling_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  default_cost_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  tax_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
  hsn_code TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_master_products_name ON master_products USING gin (to_tsvector('english', name || ' ' || brand));
CREATE INDEX IF NOT EXISTS idx_master_products_category ON master_products (category);

-- 3. Shop Inventory Products
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  barcode TEXT NOT NULL,
  master_barcode TEXT REFERENCES master_products(barcode),
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'General',
  unit TEXT NOT NULL DEFAULT 'pcs',
  pack_size TEXT NOT NULL DEFAULT '1 pc',
  mrp NUMERIC(12, 2) NOT NULL DEFAULT 0,
  selling_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  cost_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  tax_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
  hsn_code TEXT,
  stock_qty NUMERIC(12, 3) NOT NULL DEFAULT 0,
  low_stock_threshold NUMERIC(12, 3) NOT NULL DEFAULT 5,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (shop_id, barcode)
);

CREATE INDEX IF NOT EXISTS idx_products_shop_barcode ON products (shop_id, barcode);

-- 4. Customers (Looked up by phone number per shop)
CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  phone TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT,
  address TEXT,
  gstin TEXT,
  loyalty_points INTEGER NOT NULL DEFAULT 0,
  total_spent NUMERIC(12, 2) NOT NULL DEFAULT 0,
  visit_count INTEGER NOT NULL DEFAULT 0,
  credit_balance NUMERIC(12, 2) NOT NULL DEFAULT 0,
  last_visit_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (shop_id, phone)
);

CREATE INDEX IF NOT EXISTS idx_customers_shop_phone ON customers (shop_id, phone);

-- 5. Vendors (Suppliers)
CREATE TABLE IF NOT EXISTS vendors (
  id TEXT PRIMARY KEY,
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  gstin TEXT,
  address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Vendor Invoices (Purchase / Inventory Intake)
CREATE TABLE IF NOT EXISTS vendor_invoices (
  id TEXT PRIMARY KEY,
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  vendor_id TEXT NOT NULL REFERENCES vendors(id),
  vendor_name TEXT NOT NULL,
  invoice_number TEXT NOT NULL,
  invoice_date DATE NOT NULL,
  subtotal NUMERIC(12, 2) NOT NULL DEFAULT 0,
  tax_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS vendor_invoice_items (
  id TEXT PRIMARY KEY,
  vendor_invoice_id TEXT NOT NULL REFERENCES vendor_invoices(id) ON DELETE CASCADE,
  barcode TEXT NOT NULL,
  product_name TEXT NOT NULL,
  qty NUMERIC(12, 3) NOT NULL,
  cost_price NUMERIC(12, 2) NOT NULL,
  mrp NUMERIC(12, 2) NOT NULL,
  selling_price NUMERIC(12, 2) NOT NULL,
  tax_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
  line_total NUMERIC(12, 2) NOT NULL
);

-- 7. Bills (POS Sales)
CREATE TABLE IF NOT EXISTS bills (
  id TEXT PRIMARY KEY,
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  bill_number TEXT NOT NULL,
  customer_id TEXT REFERENCES customers(id),
  customer_phone TEXT,
  customer_name TEXT,
  subtotal NUMERIC(12, 2) NOT NULL,
  discount_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  tax_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  round_off NUMERIC(10, 2) NOT NULL DEFAULT 0,
  grand_total NUMERIC(12, 2) NOT NULL,
  total_cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'upi', 'card', 'credit')),
  amount_tendered NUMERIC(12, 2),
  change_due NUMERIC(12, 2),
  printed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (shop_id, bill_number)
);

CREATE INDEX IF NOT EXISTS idx_bills_shop_created ON bills (shop_id, created_at DESC);

CREATE TABLE IF NOT EXISTS bill_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_id TEXT NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  barcode TEXT NOT NULL,
  name TEXT NOT NULL,
  qty NUMERIC(12, 3) NOT NULL,
  mrp NUMERIC(12, 2) NOT NULL,
  unit_price NUMERIC(12, 2) NOT NULL,
  cost_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  tax_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
  tax_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  line_total NUMERIC(12, 2) NOT NULL
);

-- 8. Stock Movements (Audit Trail)
CREATE TABLE IF NOT EXISTS stock_movements (
  id TEXT PRIMARY KEY,
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  barcode TEXT NOT NULL,
  product_name TEXT NOT NULL,
  change_qty NUMERIC(12, 3) NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('sale', 'vendor_invoice', 'manual_adjustment', 'initial')),
  reference_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9. Shop Users (Gmail + PIN Login & User Management)
CREATE TABLE IF NOT EXISTS app_users (
  id TEXT PRIMARY KEY,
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

-- 10. Analytics Daily Summary View
CREATE OR REPLACE VIEW analytics_daily_summary AS
SELECT
  shop_id,
  DATE(created_at AT TIME ZONE 'UTC') AS sale_date,
  COUNT(*) AS bills_count,
  SUM(grand_total) AS total_revenue,
  SUM(grand_total - total_cost) AS gross_profit,
  SUM(tax_total) AS total_tax
FROM bills
GROUP BY shop_id, DATE(created_at AT TIME ZONE 'UTC');

-- 11. Row Level Security Policies
ALTER TABLE shops ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE vendors ENABLE ROW LEVEL SECURITY;
ALTER TABLE vendor_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE vendor_invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE bill_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "master_products_read_all" ON master_products;
CREATE POLICY "master_products_read_all" ON master_products FOR SELECT USING (true);

DROP POLICY IF EXISTS "master_products_insert_auth" ON master_products;
CREATE POLICY "master_products_insert_auth" ON master_products FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "shops_owner_all" ON shops;
CREATE POLICY "shops_owner_all" ON shops FOR ALL TO authenticated
  USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());

DROP POLICY IF EXISTS "products_shop_owner" ON products;
CREATE POLICY "products_shop_owner" ON products FOR ALL TO authenticated
  USING (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()))
  WITH CHECK (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()));

DROP POLICY IF EXISTS "customers_shop_owner" ON customers;
CREATE POLICY "customers_shop_owner" ON customers FOR ALL TO authenticated
  USING (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()))
  WITH CHECK (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()));

DROP POLICY IF EXISTS "vendors_shop_owner" ON vendors;
CREATE POLICY "vendors_shop_owner" ON vendors FOR ALL TO authenticated
  USING (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()))
  WITH CHECK (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()));

DROP POLICY IF EXISTS "vendor_invoices_shop_owner" ON vendor_invoices;
CREATE POLICY "vendor_invoices_shop_owner" ON vendor_invoices FOR ALL TO authenticated
  USING (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()))
  WITH CHECK (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()));

DROP POLICY IF EXISTS "vendor_invoice_items_shop_owner" ON vendor_invoice_items;
CREATE POLICY "vendor_invoice_items_shop_owner" ON vendor_invoice_items FOR ALL TO authenticated
  USING (vendor_invoice_id IN (SELECT id FROM vendor_invoices WHERE shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid())))
  WITH CHECK (vendor_invoice_id IN (SELECT id FROM vendor_invoices WHERE shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid())));

DROP POLICY IF EXISTS "bills_shop_owner" ON bills;
CREATE POLICY "bills_shop_owner" ON bills FOR ALL TO authenticated
  USING (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()))
  WITH CHECK (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()));

DROP POLICY IF EXISTS "bill_items_shop_owner" ON bill_items;
CREATE POLICY "bill_items_shop_owner" ON bill_items FOR ALL TO authenticated
  USING (bill_id IN (SELECT id FROM bills WHERE shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid())))
  WITH CHECK (bill_id IN (SELECT id FROM bills WHERE shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid())));

DROP POLICY IF EXISTS "stock_movements_shop_owner" ON stock_movements;
CREATE POLICY "stock_movements_shop_owner" ON stock_movements FOR ALL TO authenticated
  USING (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()))
  WITH CHECK (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()));

DROP POLICY IF EXISTS "app_users_shop_owner" ON app_users;
CREATE POLICY "app_users_shop_owner" ON app_users FOR ALL TO authenticated
  USING (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()))
  WITH CHECK (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()));

-- 12. Schema & Table Grants (required for Supabase PostgREST API access)
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT SELECT ON public.master_products TO anon, authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated;
