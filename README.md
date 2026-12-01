# ShopPulse Mobile POS (Phase 1)

An offline-first **Mobile POS SaaS** for small shop owners built with **Next.js (App Router)**, **IndexedDB**, **Tailwind CSS**, **Supabase**, and **Vercel** (with a clean adapter layer for **AWS** migration in Phase 2).

## Phase 1 Features Implemented

1. **POS Billing (`/`)**
   - Mobile camera barcode scanning (`@zxing/browser`) + manual/hardware scanner input + quick product tap grid.
   - Automatic **Master Product Catalog** lookup by barcode: scanning any known product auto-populates name, brand, category, unit, MRP, default prices, GST rate, and HSN code.
   - Cart management (`+/-`, tax calculation, hold/resume bills).
   - **Customer Lookup by Phone Number**: 10-digit phone lookup with instant inline registration for new customers, visit count, loyalty points, and credit/udhar tracking.
   - Payment modes: Cash (with change-due calculator), UPI, Card, Credit.
   - **Print Bill if Customer Asks**: Toggleable thermal receipt printing (`58mm` / `80mm` `@media print` layout) + Share/Copy receipt text for WhatsApp.

2. **Inventory & Master Product Catalog (`/inventory`)**
   - Pre-seeded Master Catalog of known FMCG/grocery products (`src/lib/data/master-catalog-seed.ts`).
   - Shop Stock view with low-stock alerts and quick stock adjustment.
   - Scan any barcode to import from Master Catalog or create a new custom product.

3. **Vendor Invoice Intake / Restock (`/vendors`)**
   - Manage suppliers/vendors.
   - Enter Vendor Invoice # & Date, scan product barcodes (auto-fills from Shop Inventory or Master Catalog), set quantity, cost price, selling price, and MRP, and atomically restock inventory.

4. **Customers & Bill History (`/customers`)**
   - Search customers by phone number or name.
   - View past bills and reprint thermal receipts anytime.

5. **Cloud Analytics & Sync (`/analytics`)**
   - Offline-first IndexedDB outbox (`sync_queue`) that syncs to **Supabase** when online.
   - Revenue, Gross Profit, GST collected, Vendor Spend, Payment Split, Top Products, and Low-Stock Alerts.

## Setup & Deployment

### 1. Local Development
```bash
pnpm install
pnpm dev
```

### 2. Supabase (Phase 1 Cloud Analytics)
1. Create a Supabase project.
2. Run the SQL migration in `supabase/migrations/001_initial_schema.sql` in the Supabase SQL Editor.
3. Copy `.env.example` to `.env.local` and set:
   - `NEXT_PUBLIC_CLOUD_PROVIDER=supabase`
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`

### 3. Deploy to Vercel
- Connect the repository to Vercel (uses `vercel.json`).
- Add the environment variables above in Vercel Project Settings.
- Open on mobile and tap **Add to Home Screen** to install as an offline-capable PWA.

### 4. Migrating to AWS (Phase 2)
- `supabase/migrations/001_initial_schema.sql` is standard PostgreSQL compatible with **AWS RDS PostgreSQL / Aurora**.
- Implement the endpoints in `src/lib/cloud/aws-adapter.ts` behind AWS API Gateway + Lambda/ECS and set `NEXT_PUBLIC_CLOUD_PROVIDER=aws`.
