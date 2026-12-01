-- Production RLS & Multi-Tenant Isolation for Supabase
-- Run after 001_initial_schema.sql

ALTER TABLE shops ADD COLUMN IF NOT EXISTS owner_user_id UUID REFERENCES auth.users(id);
CREATE INDEX IF NOT EXISTS idx_shops_owner ON shops (owner_user_id);

-- Enable Row Level Security on all tenant tables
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

-- Master Catalog: readable by any authenticated user, writable by authenticated users for crowdsourced products
CREATE POLICY "master_products_read_all" ON master_products
  FOR SELECT USING (true);

CREATE POLICY "master_products_insert_auth" ON master_products
  FOR INSERT TO authenticated WITH CHECK (true);

-- Shops: owners can manage their own shop
CREATE POLICY "shops_owner_all" ON shops
  FOR ALL TO authenticated
  USING (owner_user_id = auth.uid())
  WITH CHECK (owner_user_id = auth.uid());

-- Tenant-scoped policies via shop ownership
CREATE POLICY "products_shop_owner" ON products
  FOR ALL TO authenticated
  USING (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()))
  WITH CHECK (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()));

CREATE POLICY "customers_shop_owner" ON customers
  FOR ALL TO authenticated
  USING (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()))
  WITH CHECK (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()));

CREATE POLICY "vendors_shop_owner" ON vendors
  FOR ALL TO authenticated
  USING (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()))
  WITH CHECK (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()));

CREATE POLICY "vendor_invoices_shop_owner" ON vendor_invoices
  FOR ALL TO authenticated
  USING (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()))
  WITH CHECK (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()));

CREATE POLICY "vendor_invoice_items_shop_owner" ON vendor_invoice_items
  FOR ALL TO authenticated
  USING (
    vendor_invoice_id IN (
      SELECT id FROM vendor_invoices
      WHERE shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid())
    )
  )
  WITH CHECK (
    vendor_invoice_id IN (
      SELECT id FROM vendor_invoices
      WHERE shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid())
    )
  );

CREATE POLICY "bills_shop_owner" ON bills
  FOR ALL TO authenticated
  USING (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()))
  WITH CHECK (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()));

CREATE POLICY "bill_items_shop_owner" ON bill_items
  FOR ALL TO authenticated
  USING (
    bill_id IN (
      SELECT id FROM bills
      WHERE shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid())
    )
  )
  WITH CHECK (
    bill_id IN (
      SELECT id FROM bills
      WHERE shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid())
    )
  );

CREATE POLICY "stock_movements_shop_owner" ON stock_movements
  FOR ALL TO authenticated
  USING (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()))
  WITH CHECK (shop_id IN (SELECT id FROM shops WHERE owner_user_id = auth.uid()));
