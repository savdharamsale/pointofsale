# ShopPulse Mobile POS (Phase 1)

An offline-first **Mobile POS SaaS** for small shop owners (Kirana & Pet Store ready) built with **Next.js (App Router)**, **IndexedDB**, **Tailwind CSS**, **Supabase**, **LlamaIndex OCRia-nano-1 (`@llamaindex/liteparse`)**, and **Vercel** (with a clean adapter layer for **AWS** migration in Phase 2).

## Phase 1 Features

1. **POS Billing (`/`)**
   - Mobile camera barcode scanning (`@zxing/browser`) + manual/hardware scanner input + category-filtered Quick Add grid (30+ Kirana & Pet Care items).
   - Automatic **Master Product Catalog** lookup by barcode: scanning any known product auto-populates name, brand, category, unit, MRP, default prices, GST rate, and HSN code.
   - Cart management (`+/-`, tax calculation, hold/resume bills).
   - **Customer Lookup by Phone Number**: 10-digit phone lookup with instant inline registration for new customers, visit count, loyalty points, and credit/udhar tracking.
   - Payment modes: Cash (with change-due calculator), UPI, Card, Credit.
   - **Print Bill if Customer Asks**: Toggleable thermal receipt printing (`58mm` / `80mm` `@media print` layout) + Share/Copy receipt text for WhatsApp.

2. **Security: Gmail & PIN Login + User Management**
   - Lock screen (`AuthGate`) supporting **4–6 digit PIN login** (default owner PIN: `1234`), **Gmail + PIN login**, **Google OAuth** (when Supabase Auth is configured), and **New User** creation.
   - Staff & User Account management (`Owner`, `Manager`, `Cashier`) in `/analytics`.

3. **Inventory & Master Product Catalog (`/inventory`)**
   - Pre-seeded Master Catalog of 30+ Kirana & Pet Store products (`src/lib/data/master-catalog-seed.ts`).
   - Shop Stock view with low-stock alerts, stock adjustments, and CSV export.

4. **Vendor Invoice Intake / Restock (`/vendors`)**
   - **Scan Invoice PDF/Photo (OCRia-nano-1)**: Upload a vendor invoice PDF or photo to `/api/ocr-invoice` powered by `@llamaindex/liteparse` (`ocrBackend: "ocria-nano"`) to extract line items automatically.
   - **Guided Barcode Intake**: Scan a product barcode to auto-fill details and enter quantity, purchase price, selling price, and MRP.
   - **Bulk Excel / CSV Import**: Download the sample template or import an Excel-compatible CSV purchase sheet.

5. **Customers & Bill History (`/customers`)**
   - Search customers by phone number or name, settle credit (udhar) balances, view past bills, export bills CSV, and reprint thermal receipts.

6. **Cloud Analytics & Sync (`/analytics`)**
   - Offline-first IndexedDB outbox (`sync_queue`) that syncs automatically via `/api/sync` to **Supabase** when online.
   - Revenue, Gross Profit, GST collected, Vendor Spend, Payment Split, Top Products, and Low-Stock Alerts.

## Setup & Deployment

### 1. Local Development
```bash
pnpm install
pnpm dev
```

### 2. Supabase Database Setup
1. Open **Supabase Dashboard → SQL Editor → New Query**.
2. Paste and run the combined idempotent script in `supabase/setup_all.sql` (or run `001_initial_schema.sql`, `002_rls_and_analytics.sql`, `003_users_and_pin_auth.sql` in order).

### 3. Deploy to Vercel
1. Import `savdharamsale/pointofsale` in **Vercel** (Production Branch: `main`).
2. Connect the **Supabase Vercel Integration** (or set `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` / `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`).
3. Verify `/api/health` and `/api/sync` return `"configured": true`.
4. Open on mobile and tap **Add to Home Screen** to install as an offline-capable PWA.

### 4. Migrating to AWS (Phase 2)
- `supabase/setup_all.sql` is standard PostgreSQL compatible with **AWS RDS PostgreSQL / Aurora**.
- Implement the endpoints in `src/lib/cloud/aws-adapter.ts` behind AWS API Gateway + Lambda/ECS and set `NEXT_PUBLIC_CLOUD_PROVIDER=aws`.
