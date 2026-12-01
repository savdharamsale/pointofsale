import type { CloudBackendAdapter } from './adapter';
import { AwsCloudAdapter } from './aws-adapter';
import { SupabaseCloudAdapter } from './supabase-adapter';

let cachedAdapter: CloudBackendAdapter | null = null;

export function getCloudAdapter(): CloudBackendAdapter {
  if (cachedAdapter) return cachedAdapter;
  const provider = process.env.NEXT_PUBLIC_CLOUD_PROVIDER ?? 'supabase';
  cachedAdapter = provider === 'aws' ? new AwsCloudAdapter() : new SupabaseCloudAdapter();
  return cachedAdapter;
}
