import { NextRequest, NextResponse } from 'next/server';
import { serverEnv } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { normalizePhoneE164 } from '@/lib/phone';

export async function POST(request: NextRequest) {
  const providedKey =
    request.headers.get('x-api-key') ??
    request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');

  const expectedSecret = serverEnv.crm.webhookSecret || serverEnv.crm.apiKey;
  if (!expectedSecret || providedKey !== expectedSecret) {
    return NextResponse.json({ ok: false, error: 'Unauthorized CRM webhook' }, { status: 401 });
  }

  // Loop prevention: ignore events echoed from this service
  if (request.headers.get('x-integration-source') === 'whatsapp-manager') {
    return NextResponse.json({ ok: true, ignored: 'loop_prevention' });
  }

  const payload = (await request.json().catch(() => ({}))) as {
    eventId?: string;
    eventType?: string;
    leadId?: string;
    name?: string;
    phone?: string;
    email?: string;
    location?: string;
    bhkConfig?: string;
    status?: string;
  };

  if (!payload.eventType || !payload.phone) {
    return NextResponse.json({ ok: false, error: 'eventType and phone are required' }, { status: 400 });
  }

  const idempotencyKey = payload.eventId || `crm_${payload.eventType}_${payload.leadId ?? payload.phone}`;
  const admin = createAdminClient();

  const { data: dup } = await admin
    .from('integration_events')
    .select('id')
    .eq('idempotency_key', idempotencyKey)
    .maybeSingle();

  if (dup) {
    return NextResponse.json({ ok: true, deduplicated: true });
  }

  const norm = normalizePhoneE164(payload.phone);
  if (!norm.valid || !norm.e164) {
    return NextResponse.json({ ok: false, error: 'Invalid phone number' }, { status: 400 });
  }

  await admin.from('contacts').upsert(
    {
      phone_e164: norm.e164,
      display_name: payload.name || norm.e164,
      email: payload.email ?? null,
      location: payload.location ?? null,
      bhk_config: payload.bhkConfig ?? null,
      crm_lead_id: payload.leadId ?? null,
      lead_status: payload.status ?? 'new',
      lead_source: 'apple_interiors_crm',
      crm_synced_at: new Date().toISOString(),
    },
    { onConflict: 'phone_e164' }
  );

  await admin.from('integration_events').insert({
    direction: 'inbound',
    entity_type: payload.eventType,
    entity_id: payload.leadId ?? null,
    idempotency_key: idempotencyKey,
    status: 'success',
    request_payload: payload,
  });

  return NextResponse.json({ ok: true });
}
