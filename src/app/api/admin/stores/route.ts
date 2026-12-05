import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

function getServerSupabase() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key || url.includes('your-project-id')) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export interface StoreReportSummary {
  id: string;
  name: string;
  ownerName: string;
  phone: string;
  address: string;
  gstin?: string;
  billsCount: number;
  totalRevenue: number;
  grossProfit: number;
  totalTax: number;
  productsCount: number;
  customersCount: number;
  source: 'supabase' | 'local';
}

export async function GET() {
  const sb = getServerSupabase();
  if (!sb) {
    return NextResponse.json({ configured: false, stores: [] });
  }

  const [shopsRes, billsRes, prodsRes, custsRes] = await Promise.all([
    sb.from('shops').select('*').order('created_at', { ascending: true }),
    sb.from('bills').select('shop_id, grand_total, total_cost, tax_total'),
    sb.from('products').select('shop_id'),
    sb.from('customers').select('shop_id'),
  ]);

  if (shopsRes.error) {
    return NextResponse.json({ configured: true, error: shopsRes.error.message, stores: [] }, { status: 500 });
  }

  const stores: StoreReportSummary[] = (shopsRes.data ?? []).map((shop) => {
    const shopBills = (billsRes.data ?? []).filter((b) => b.shop_id === shop.id);
    const totalRevenue = shopBills.reduce((s, b) => s + Number(b.grand_total ?? 0), 0);
    const totalCost = shopBills.reduce((s, b) => s + Number(b.total_cost ?? 0), 0);
    const totalTax = shopBills.reduce((s, b) => s + Number(b.tax_total ?? 0), 0);

    return {
      id: shop.id,
      name: shop.name,
      ownerName: shop.owner_name,
      phone: shop.phone,
      address: shop.address ?? '',
      gstin: shop.gstin ?? undefined,
      billsCount: shopBills.length,
      totalRevenue: Math.round(totalRevenue * 100) / 100,
      grossProfit: Math.round((totalRevenue - totalCost) * 100) / 100,
      totalTax: Math.round(totalTax * 100) / 100,
      productsCount: (prodsRes.data ?? []).filter((p) => p.shop_id === shop.id).length,
      customersCount: (custsRes.data ?? []).filter((c) => c.shop_id === shop.id).length,
      source: 'supabase',
    };
  });

  return NextResponse.json({ configured: true, stores });
}

export async function POST(request: NextRequest) {
  const sb = getServerSupabase();
  if (!sb) {
    return NextResponse.json({ configured: false, error: 'Supabase not configured' }, { status: 200 });
  }

  const body = (await request.json()) as {
    id: string;
    name: string;
    ownerName: string;
    phone: string;
    address?: string;
    gstin?: string;
    paperWidthMm?: 58 | 80;
  };

  const { error } = await sb.from('shops').upsert({
    id: body.id,
    name: body.name,
    owner_name: body.ownerName,
    phone: body.phone,
    address: body.address ?? '',
    gstin: body.gstin ?? null,
    currency_symbol: '₹',
    tax_inclusive: true,
    receipt_footer: 'Thank you for shopping with us!',
    paper_width_mm: body.paperWidthMm ?? 58,
    updated_at: new Date().toISOString(),
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, id: body.id });
}
