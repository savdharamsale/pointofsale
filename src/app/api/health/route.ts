import { NextResponse } from 'next/server';
import { getCloudAdapter } from '@/lib/cloud';

export async function GET() {
  const adapter = getCloudAdapter();
  return NextResponse.json({
    status: 'ok',
    app: 'shoppulse-mobile-pos',
    cloudProvider: adapter.providerName,
    cloudConfigured: adapter.isConfigured(),
    timestamp: new Date().toISOString(),
  });
}
