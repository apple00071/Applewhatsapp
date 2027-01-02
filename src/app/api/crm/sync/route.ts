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
    action?: 'test' | 'toggle' | 'push_lead';
    is_enabled?: boolean;
    contactId?: string;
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

  if (body.action === 'push_lead' && body.contactId) {
    const { data: contact } = await admin.from('contacts').select('*').eq('id', body.contactId).single();
    if (!contact) return apiError('Contact not found', 404);

    const { data: msgRows } = await admin.from('messages').select('id').eq('contact_id', contact.id);
    const msgIds = (msgRows ?? []).map((m) => m.id);
    const attachments: Array<{ name: string; url: string }> = [];

    if (msgIds.length > 0) {
      const { data: atts } = await admin
        .from('message_attachments')
        .select('storage_path, file_name')
        .in('message_id', msgIds)
        .order('created_at', { ascending: false })
        .limit(10);

      for (const att of atts ?? []) {
        if (!att.storage_path) continue;
        const { data: signed } = await admin.storage
          .from('whatsapp-media')
          .createSignedUrl(att.storage_path, 31536000);
        if (signed?.signedUrl) {
          attachments.push({ name: att.file_name ?? 'attachment.jpg', url: signed.signedUrl });
        }
      }
    }

    const phoneClean = contact.phone_e164.replace(/^\+/, '');
    const lookup = await crmRequest(`?phone=${encodeURIComponent(phoneClean)}`);
    const existingList = (lookup.data as { data?: Array<{ id?: string }> } | undefined)?.data ?? [];
    const method = existingList.length > 0 ? 'PATCH' : 'POST';

    const payload = {
      client_name: contact.display_name,
      phone: phoneClean,
      site_project: [contact.location, contact.bhk_config, contact.property_type].filter(Boolean).join(', ') || undefined,
      assigned_by: auth.ctx.fullName,
      remarks: contact.interior_requirements || 'Synced from Apple Interiors WhatsApp Manager',
      ...(attachments[0]
        ? {
            floor_plan_url: attachments[0].url,
            floor_plan_name: attachments[0].name,
            attachments,
          }
        : {}),
    };

    const res = await crmRequest('', { method, body: JSON.stringify(payload) });
    const leadId = (res.data as { data?: { id?: string } } | undefined)?.data?.id ?? existingList[0]?.id;

    if (res.ok && leadId) {
      await admin
        .from('contacts')
        .update({ crm_lead_id: String(leadId), crm_synced_at: new Date().toISOString() })
        .eq('id', contact.id);
    }

    await admin.from('integration_events').insert({
      direction: 'outbound',
      entity_type: method === 'PATCH' ? 'lead_attachment_update' : 'lead_create',
      entity_id: leadId ? String(leadId) : contact.id,
      idempotency_key: `crm_push_${contact.id}_${Date.now()}`,
      status: res.ok ? 'success' : 'failed',
      request_payload: payload,
      response_payload: (res.data as Record<string, unknown>) ?? null,
      error_message: res.error ?? null,
    });

    if (!res.ok) return apiError(res.error ?? 'CRM sync failed', 502);
    return apiOk({ synced: true, method, leadId, attachmentsCount: attachments.length });
  }

  return apiError('Unsupported CRM action', 400);
}
