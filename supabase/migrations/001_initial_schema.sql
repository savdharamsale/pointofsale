-- Mobile POS SaaS Database Schema
-- Compatible with Supabase (PostgreSQL) in Phase 1 and AWS RDS PostgreSQL / Aurora in Phase 2.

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
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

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
  id UUID PRIMARY KEY,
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
  id UUID PRIMARY KEY,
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
  id UUID PRIMARY KEY,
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
  id UUID PRIMARY KEY,
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  vendor_id UUID NOT NULL REFERENCES vendors(id),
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
  id UUID PRIMARY KEY,
  vendor_invoice_id UUID NOT NULL REFERENCES vendor_invoices(id) ON DELETE CASCADE,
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
  id UUID PRIMARY KEY,
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  bill_number TEXT NOT NULL,
  customer_id UUID REFERENCES customers(id),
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
  bill_id UUID NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
  product_id UUID NOT NULL,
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
  id UUID PRIMARY KEY,
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  product_id UUID NOT NULL,
  barcode TEXT NOT NULL,
  product_name TEXT NOT NULL,
  change_qty NUMERIC(12, 3) NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('sale', 'vendor_invoice', 'manual_adjustment', 'initial')),
  reference_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9. Analytics Daily Summary View (Used by Cloud Analytics Dashboard)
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
