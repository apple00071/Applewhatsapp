import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { serverEnv } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { verifyMetaWebhookSignature } from '@/lib/whatsapp/webhook';
import { processMetaWebhookPayload } from '@/lib/whatsapp/webhook-processor';

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const mode = searchParams.get('hub.mode');
  const token = searchParams.get('hub.verify_token');
  const challenge = searchParams.get('hub.challenge');

  if (
    mode === 'subscribe' &&
    token &&
    serverEnv.whatsapp.webhookVerifyToken &&
    token === serverEnv.whatsapp.webhookVerifyToken &&
    challenge
  ) {
    return new NextResponse(challenge, {
      status: 200,
      headers: { 'Content-Type': 'text/plain' },
    });
  }

  return NextResponse.json({ error: 'Webhook verification failed' }, { status: 403 });
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get('x-hub-signature-256');

  if (!serverEnv.whatsapp.appSecret) {
    return NextResponse.json(
      { error: 'WHATSAPP_APP_SECRET is not configured' },
      { status: 500 }
    );
  }

  if (!verifyMetaWebhookSignature(rawBody, signature, serverEnv.whatsapp.appSecret)) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const eventKey = crypto.createHash('sha256').update(rawBody).digest('hex');

  try {
    const admin = createAdminClient();
    const { data: existing } = await admin
      .from('webhook_events')
      .select('id')
      .eq('event_key', eventKey)
      .maybeSingle();

    if (existing) {
      return NextResponse.json({ ok: true, deduplicated: true });
    }

    await admin.from('webhook_events').insert({
      source: 'meta_whatsapp',
      event_key: eventKey,
      event_type: String(payload.object ?? 'whatsapp_business_account'),
      payload,
      status: 'processing',
    });

    await processMetaWebhookPayload(payload);

    await admin
      .from('webhook_events')
      .update({ status: 'processed', processed_at: new Date().toISOString() })
      .eq('event_key', eventKey);

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Processing failed' },
      { status: 500 }
    );
  }
}
