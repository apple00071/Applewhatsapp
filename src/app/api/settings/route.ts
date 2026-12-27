import { NextRequest } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { apiOk, apiError } from '@/lib/api-response';
import { createAdminClient } from '@/lib/supabase/admin';
import { getCredentialStatus, serverEnv } from '@/lib/env';
import { recordAuditLog } from '@/lib/audit';

export async function GET() {
  const auth = await requireApiAuth('settings:view');
  if (!auth.ok) return auth.response;

  const admin = createAdminClient();
  const [{ data: settings }, { data: webhooks }, { data: audits }] = await Promise.all([
    admin.from('app_settings').select('key, value, updated_at'),
    admin.from('webhook_events').select('id, source, event_type, status, error_message, received_at, processed_at').order('received_at', { ascending: false }).limit(30),
    admin.from('audit_logs').select('id, action, resource_type, resource_id, metadata, created_at').order('created_at', { ascending: false }).limit(30),
  ]);

  return apiOk({
    credentials: getCredentialStatus(),
    whatsappConfig: {
      phoneNumberId: serverEnv.whatsapp.phoneNumberId,
      businessAccountId: serverEnv.whatsapp.businessAccountId,
      appId: serverEnv.whatsapp.appId,
      apiVersion: serverEnv.whatsapp.apiVersion,
      demoMode: serverEnv.app.demoMode,
      proposedWebhookUrl: `${serverEnv.app.url}/api/webhooks/whatsapp`,
      legacyWebhookUrl: 'https://appleinteriors.in/api/whatsapp-webhook',
    },
    settings: Object.fromEntries((settings ?? []).map((s) => [s.key, s.value])),
    webhooks: webhooks ?? [],
    auditLogs: audits ?? [],
  });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireApiAuth('settings:manage');
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => ({}))) as {
    key?: string;
    value?: Record<string, unknown>;
  };

  if (!body.key || !body.value || !['business', 'compliance'].includes(body.key)) {
    return apiError('Valid settings key (business|compliance) and value are required', 400);
  }

  const admin = createAdminClient();
  const { error } = await admin
    .from('app_settings')
    .upsert({ key: body.key, value: body.value, updated_by: auth.ctx.userId }, { onConflict: 'key' });

  if (error) return apiError(error.message, 500);

  await recordAuditLog({
    actorId: auth.ctx.userId,
    action: `settings.update.${body.key}`,
    resourceType: 'app_settings',
    resourceId: body.key,
  });

  return apiOk({ updated: true });
}
