import { NextRequest } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { apiOk, apiError } from '@/lib/api-response';
import { createAdminClient } from '@/lib/supabase/admin';
import { crmRequest } from '@/lib/crm/client';
import { serverEnv } from '@/lib/env';

export async function GET() {
  const auth = await requireApiAuth('crm:view');
  if (!auth.ok) return auth.response;

  const admin = createAdminClient();
  const [{ data: config }, { data: events }] = await Promise.all([
    admin.from('crm_integration').select('*').limit(1).maybeSingle(),
    admin.from('integration_events').select('*').order('created_at', { ascending: false }).limit(50),
  ]);

  return apiOk({
    configured: Boolean(serverEnv.crm.apiKey),
    baseUrl: serverEnv.crm.baseUrl,
    config,
    events: events ?? [],
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireApiAuth('crm:manage');
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => ({}))) as {
    action?: 'test' | 'toggle';
    is_enabled?: boolean;
  };

  const admin = createAdminClient();

  if (body.action === 'test') {
    const res = await crmRequest('?phone=9603960337');
    const isConnected = res.ok || res.status === 404;
    await admin
      .from('crm_integration')
      .update({
        last_tested_at: new Date().toISOString(),
        last_test_status: isConnected ? 'connected' : `error_${res.status}`,
      })
      .neq('id', '00000000-0000-0000-0000-000000000000');

    await admin.from('integration_events').insert({
      direction: 'outbound',
      entity_type: 'connection_test',
      idempotency_key: `crm_test_${Date.now()}`,
      status: isConnected ? 'success' : 'failed',
      response_payload: (res.data as Record<string, unknown>) ?? null,
      error_message: isConnected ? null : (res.error ?? null),
    });

    if (!isConnected) return apiError(res.error ?? 'CRM test failed', 502);
    return apiOk({ connected: true, data: res.data });
  }

  if (body.action === 'toggle' && typeof body.is_enabled === 'boolean') {
    await admin
      .from('crm_integration')
      .update({ is_enabled: body.is_enabled, updated_by: auth.ctx.userId })
      .neq('id', '00000000-0000-0000-0000-000000000000');
    return apiOk({ is_enabled: body.is_enabled });
  }

  return apiError('Unsupported CRM action', 400);
}
