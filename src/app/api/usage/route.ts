import { NextRequest } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { apiOk, apiError } from '@/lib/api-response';
import { createAdminClient } from '@/lib/supabase/admin';
import { recordAuditLog } from '@/lib/audit';

export async function GET() {
  const auth = await requireApiAuth('usage:view');
  if (!auth.ok) return auth.response;

  const admin = createAdminClient();
  const [{ data: pricingRow }, { data: records }] = await Promise.all([
    admin.from('app_settings').select('value').eq('key', 'pricing').maybeSingle(),
    admin.from('usage_records').select('*').order('date', { ascending: false }).limit(90),
  ]);

  return apiOk({
    pricing: pricingRow?.value ?? {
      currency: 'INR',
      marketing_rate: 0.88,
      utility_rate: 0.125,
      authentication_rate: 0.125,
      service_rate: 0,
    },
    records: records ?? [],
  });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireApiAuth('settings:manage');
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => ({}))) as {
    marketing_rate?: number;
    utility_rate?: number;
    authentication_rate?: number;
    service_rate?: number;
  };

  const admin = createAdminClient();
  const value = {
    currency: 'INR',
    marketing_rate: Number(body.marketing_rate ?? 0.88),
    utility_rate: Number(body.utility_rate ?? 0.125),
    authentication_rate: Number(body.authentication_rate ?? 0.125),
    service_rate: Number(body.service_rate ?? 0),
    note: 'Configurable estimated Meta India pricing rates.',
  };

  const { error } = await admin
    .from('app_settings')
    .upsert({ key: 'pricing', value, updated_by: auth.ctx.userId }, { onConflict: 'key' });

  if (error) return apiError(error.message, 500);

  await recordAuditLog({
    actorId: auth.ctx.userId,
    action: 'usage.update_pricing',
    resourceType: 'app_settings',
    resourceId: 'pricing',
    metadata: value,
  });

  return apiOk(value);
}
