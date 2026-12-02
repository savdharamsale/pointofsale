import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export async function GET(request: NextRequest) {
  const shopId = request.nextUrl.searchParams.get('shopId');
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY;

  if (!url || !serviceKey || url.includes('your-project-id')) {
    return NextResponse.json(
      {
        configured: false,
        provider: process.env.NEXT_PUBLIC_CLOUD_PROVIDER ?? 'supabase',
        message: 'Cloud analytics not configured; using local IndexedDB analytics.',
      },
      { status: 200 },
    );
  }

  if (!shopId) {
    return NextResponse.json({ error: 'Missing shopId query parameter' }, { status: 400 });
  }

  const supabase = createClient(url, serviceKey);
  const { data, error } = await supabase
    .from('analytics_daily_summary')
    .select('*')
    .eq('shop_id', shopId)
    .order('sale_date', { ascending: false })
    .limit(30);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    configured: true,
    provider: 'supabase',
    dailySummary: data ?? [],
  });
}
