import { createAdminClient } from '@/lib/supabase/admin';
import { serverEnv } from '@/lib/env';
import { normalizePhoneE164 } from '@/lib/phone';
import { detectOptOutKeyword, shouldUpdateMessageStatus } from '@/lib/whatsapp/webhook';
import { getMetaMediaMetadata } from '@/lib/whatsapp/client';
import { runInboundAutomations } from '@/lib/automations/runner';

interface MetaWebhookPayload {
  object?: string;
  entry?: Array<{
    id?: string;
    changes?: Array<{
      field?: string;
      value?: Record<string, unknown>;
    }>;
  }>;
}

export async function processMetaWebhookPayload(payload: MetaWebhookPayload) {
  if (payload.object !== 'whatsapp_business_account' || !Array.isArray(payload.entry)) {
    return { processed: 0, ignored: 1 };
  }

  const admin = createAdminClient();
  let processed = 0;
  let ignored = 0;

  for (const entry of payload.entry) {
    // Verify event belongs to configured WABA when entry.id is present
    if (entry.id && serverEnv.whatsapp.businessAccountId && entry.id !== serverEnv.whatsapp.businessAccountId) {
      ignored++;
      continue;
    }

    for (const change of entry.changes ?? []) {
      const field = change.field ?? 'unknown';
      const value = change.value ?? {};

      // Validate phone_number_id if present in metadata
      const metadata = value.metadata as { phone_number_id?: string } | undefined;
      if (
        metadata?.phone_number_id &&
        serverEnv.whatsapp.phoneNumberId &&
        metadata.phone_number_id !== serverEnv.whatsapp.phoneNumberId
      ) {
        ignored++;
        continue;
      }

      if (field === 'messages') {
        await handleMessagesField(admin, value);
        processed++;
      } else if (field === 'smb_message_echoes') {
        await handleSmbMessageEchoes(admin, value);
        processed++;
      } else if (field === 'smb_app_state_sync' || field === 'history') {
        await recordCoexistenceEvent(admin, field, value);
        processed++;
      } else if (field === 'message_template_status_update' || field === 'message_template_quality_update') {
        await handleTemplateUpdate(admin, value);
        processed++;
      } else {
        processed++;
      }
    }
  }

  return { processed, ignored };
}

async function upsertContactAndConversation(
  admin: ReturnType<typeof createAdminClient>,
  phoneRaw: string,
  profileName?: string
) {
  const normalized = normalizePhoneE164(phoneRaw);
  const phoneE164 = normalized.e164 ?? `+${phoneRaw.replace(/\D/g, '')}`;

  const { data: existing } = await admin
    .from('contacts')
    .select('id, display_name, assigned_to')
    .eq('phone_e164', phoneE164)
    .maybeSingle();

  let contactId = existing?.id as string | undefined;
  let assignedTo = existing?.assigned_to as string | null | undefined;

  if (!contactId) {
    const { data: created } = await admin
      .from('contacts')
      .insert({
        phone_e164: phoneE164,
        display_name: profileName || phoneE164,
        first_name: profileName || null,
        lead_source: 'whatsapp_inbound',
        last_interaction_at: new Date().toISOString(),
      })
      .select('id, assigned_to')
      .single();
    contactId = created?.id;
    assignedTo = created?.assigned_to ?? null;
  } else {
    const updatePatch: Record<string, unknown> = { last_interaction_at: new Date().toISOString() };
    if (profileName && existing?.display_name === phoneE164) {
      updatePatch.display_name = profileName;
      updatePatch.first_name = profileName;
    }
    await admin.from('contacts').update(updatePatch).eq('id', contactId);
  }

  if (!contactId) return null;

  const { data: conv } = await admin
    .from('conversations')
    .select('id, unread_count, status')
    .eq('contact_id', contactId)
    .maybeSingle();

  if (conv) {
    return { contactId, conversationId: conv.id as string, unreadCount: conv.unread_count as number, assignedTo };
  }

  const { data: newConv } = await admin
    .from('conversations')
    .insert({
      contact_id: contactId,
      assigned_to: assignedTo ?? null,
      status: 'open',
      unread_count: 0,
    })
    .select('id, unread_count')
    .single();

  if (!newConv) return null;
  return { contactId, conversationId: newConv.id as string, unreadCount: 0, assignedTo };
}

function extractMessageText(msg: Record<string, unknown>): string {
  const type = String(msg.type ?? 'text');
  if (type === 'text') return String((msg.text as { body?: string })?.body ?? '');
  if (type === 'reaction') {
    const emoji = (msg.reaction as { emoji?: string } | undefined)?.emoji;
    return emoji ? `Reacted ${emoji}` : '[Reaction removed]';
  }
  if (type === 'interactive') {
    const inter = msg.interactive as { button_reply?: { title?: string }; list_reply?: { title?: string }; nfm_reply?: { response_json?: string } } | undefined;
    return inter?.button_reply?.title ?? inter?.list_reply?.title ?? (inter?.nfm_reply ? 'Flow response submitted' : '[Interactive]');
  }
  if (type === 'button') return String((msg.button as { text?: string })?.text ?? '[Button]');
  return `[${type.toUpperCase()}]`;
}

async function handleMessagesField(
  admin: ReturnType<typeof createAdminClient>,
  value: Record<string, unknown>
) {
  const contacts = (value.contacts as Array<{ wa_id?: string; profile?: { name?: string } }>) ?? [];
  const messages = (value.messages as Array<Record<string, unknown>>) ?? [];
  const statuses = (value.statuses as Array<Record<string, unknown>>) ?? [];

  // 1. Process incoming messages
  for (const msg of messages) {
    const wamid = String(msg.id ?? '');
    const from = String(msg.from ?? '');
    if (!wamid || !from) continue;

    // Deduplicate by wamid
    const { data: dup } = await admin.from('messages').select('id').eq('wamid', wamid).maybeSingle();
    if (dup) continue;

    const contactProfile = contacts.find((c) => c.wa_id === from)?.profile?.name;
    const ctx = await upsertContactAndConversation(admin, from, contactProfile);
    if (!ctx) continue;

    const bodyText = extractMessageText(msg);
    const msgType = String(msg.type ?? 'text');
    const msgTs = msg.timestamp ? new Date(Number(msg.timestamp) * 1000).toISOString() : new Date().toISOString();
    const replyToWamid = (msg.context as { id?: string } | undefined)?.id ?? null;

    const { data: inserted } = await admin
      .from('messages')
      .insert({
        conversation_id: ctx.conversationId,
        contact_id: ctx.contactId,
        wamid,
        direction: 'inbound',
        source: 'cloud_api',
        message_type: msgType,
        body: bodyText,
        interactive_payload: msg.interactive ?? null,
        reply_to_wamid: replyToWamid,
        status: 'received',
        created_at: msgTs,
      })
      .select('id')
      .single();

    // Download inbound media (image/video/audio/document) into private Supabase Storage
    if (inserted?.id && ['image', 'video', 'audio', 'document'].includes(msgType)) {
      const mediaObj = msg[msgType] as { id?: string; mime_type?: string; filename?: string; sha256?: string } | undefined;
      if (mediaObj?.id) {
        await storeInboundMetaMedia(admin, inserted.id, ctx.contactId, mediaObj);
      }
    }

    // Update conversation: opens 24-hour customer service window
    await admin
      .from('conversations')
      .update({
        last_message_at: msgTs,
        last_message_preview: bodyText.slice(0, 140),
        last_customer_message_at: msgTs,
        unread_count: (ctx.unreadCount ?? 0) + 1,
        status: 'open',
      })
      .eq('id', ctx.conversationId);

    // Check opt-out keywords
    const matchedKeyword = detectOptOutKeyword(bodyText);
    if (matchedKeyword) {
      const normalized = normalizePhoneE164(from);
      const phoneE164 = normalized.e164 ?? `+${from}`;
      await admin
        .from('contacts')
        .update({
          opt_out: true,
          opt_out_at: new Date().toISOString(),
          opt_out_reason: `Keyword: ${matchedKeyword}`,
          marketing_consent: false,
        })
        .eq('id', ctx.contactId);

      await admin.from('suppression_list').upsert(
        {
          phone_e164: phoneE164,
          contact_id: ctx.contactId,
          reason: 'Customer opt-out keyword',
          keyword: matchedKeyword,
        },
        { onConflict: 'phone_e164' }
      );

      await admin.from('contact_consents').insert({
        contact_id: ctx.contactId,
        status: 'opted_out',
        source: 'whatsapp_keyword',
        consent_at: new Date().toISOString(),
        metadata: { keyword: matchedKeyword, message_id: inserted?.id },
      });
    } else {
      const { count: priorInbound } = await admin
        .from('messages')
        .select('id', { count: 'exact', head: true })
        .eq('contact_id', ctx.contactId)
        .eq('direction', 'inbound');

      const normalized = normalizePhoneE164(from);
      const phoneE164 = normalized.e164 ?? `+${from}`;
      const { data: contactRow } = await admin
        .from('contacts')
        .select('display_name, marketing_consent, opt_out')
        .eq('id', ctx.contactId)
        .single();

      await runInboundAutomations({
        contactId: ctx.contactId,
        conversationId: ctx.conversationId,
        phoneE164,
        displayName: contactRow?.display_name ?? contactProfile ?? phoneE164,
        marketingConsent: Boolean(contactRow?.marketing_consent),
        optOut: Boolean(contactRow?.opt_out),
        lastCustomerMessageAt: msgTs,
        messageText: bodyText,
        isFirstMessage: (priorInbound ?? 0) <= 1,
        wamid,
      });
    }
  }

  // 2. Process delivery/read/failed statuses
  for (const st of statuses) {
    const wamid = String(st.id ?? '');
    const incomingStatus = String(st.status ?? '');
    if (!wamid || !incomingStatus) continue;

    const errors = (st.errors as Array<{ code?: number; title?: string; message?: string }>) ?? [];
    const firstErr = errors[0];
    const errorCode = firstErr?.code ? String(firstErr.code) : null;
    const errorMessage = firstErr?.message ?? firstErr?.title ?? null;
    const ts = st.timestamp ? new Date(Number(st.timestamp) * 1000).toISOString() : new Date().toISOString();

    const { data: message } = await admin
      .from('messages')
      .select('id, status, campaign_id')
      .eq('wamid', wamid)
      .maybeSingle();

    if (message) {
      await admin.from('message_status_events').insert({
        message_id: message.id,
        wamid,
        status: incomingStatus,
        error_code: errorCode,
        error_message: errorMessage,
        raw_payload: st,
        event_timestamp: ts,
      });

      if (shouldUpdateMessageStatus(message.status, incomingStatus)) {
        await admin
          .from('messages')
          .update({
            status: incomingStatus,
            error_code: errorCode,
            error_message: errorMessage,
            status_updated_at: ts,
          })
          .eq('id', message.id);
      }
    }

    // Update campaign_recipients if applicable
    const { data: recipient } = await admin
      .from('campaign_recipients')
      .select('id, status')
      .eq('wamid', wamid)
      .maybeSingle();

    if (recipient && shouldUpdateMessageStatus(recipient.status, incomingStatus)) {
      await admin
        .from('campaign_recipients')
        .update({
          status: incomingStatus,
          error_code: errorCode,
          error_message: errorMessage,
          ...(incomingStatus === 'delivered' ? { delivered_at: ts } : {}),
          ...(incomingStatus === 'read' ? { read_at: ts } : {}),
        })
        .eq('id', recipient.id);
    }
  }
}

async function handleSmbMessageEchoes(
  admin: ReturnType<typeof createAdminClient>,
  value: Record<string, unknown>
) {
  const echoes = (value.message_echoes as Array<Record<string, unknown>>) ?? [];
  for (const echo of echoes) {
    const wamid = String(echo.id ?? '');
    const to = String(echo.to ?? '');
    if (!wamid || !to) continue;

    const { data: dup } = await admin.from('messages').select('id').eq('wamid', wamid).maybeSingle();
    if (dup) continue;

    const ctx = await upsertContactAndConversation(admin, to);
    if (!ctx) continue;

    const bodyText = extractMessageText(echo);
    const ts = echo.timestamp ? new Date(Number(echo.timestamp) * 1000).toISOString() : new Date().toISOString();

    await admin.from('messages').insert({
      conversation_id: ctx.conversationId,
      contact_id: ctx.contactId,
      wamid,
      direction: 'outbound',
      source: 'mobile_app_echo',
      message_type: String(echo.type ?? 'text'),
      body: bodyText,
      status: 'sent',
      created_at: ts,
    });

    await admin
      .from('conversations')
      .update({
        last_message_at: ts,
        last_message_preview: bodyText.slice(0, 140),
        unread_count: 0,
      })
      .eq('id', ctx.conversationId);
  }
}

async function recordCoexistenceEvent(
  admin: ReturnType<typeof createAdminClient>,
  field: string,
  value: Record<string, unknown>
) {
  await admin.from('webhook_events').upsert(
    {
      source: 'meta_coexistence',
      event_key: `coex_${field}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      event_type: field,
      payload: value,
      status: 'processed',
      processed_at: new Date().toISOString(),
    },
    { onConflict: 'event_key' }
  );
}

async function handleTemplateUpdate(
  admin: ReturnType<typeof createAdminClient>,
  value: Record<string, unknown>
) {
  const name = value.message_template_name ? String(value.message_template_name) : null;
  const language = value.message_template_language ? String(value.message_template_language) : null;
  const event = value.event ? String(value.event) : null;
  const reason = value.reason ? String(value.reason) : null;
  const quality = value.new_quality_score ? String(value.new_quality_score) : null;

  if (!name || !language) return;

  const updates: Record<string, unknown> = { last_synced_at: new Date().toISOString() };
  if (event) updates.status = event.toUpperCase();
  if (reason) updates.rejection_reason = reason;
  if (quality) updates.quality_score = quality;

  await admin.from('templates').update(updates).eq('name', name).eq('language', language);
}

async function storeInboundMetaMedia(
  admin: ReturnType<typeof createAdminClient>,
  messageId: string,
  contactId: string,
  mediaObj: { id?: string; mime_type?: string; filename?: string; sha256?: string }
) {
  if (!mediaObj.id) return;
  const token = process.env.WHATSAPP_ACCESS_TOKEN || serverEnv.whatsapp.accessToken;
  if (!token) return;

  try {
    const meta = await getMetaMediaMetadata(mediaObj.id);
    const res = await fetch(meta.url, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    if (!res.ok) return;

    const buf = await res.arrayBuffer();
    const ext = (meta.mime_type?.split('/')[1] ?? 'bin').split(';')[0];
    const fileName = mediaObj.filename ?? `inbound_${mediaObj.id}.${ext}`;
    const storagePath = `inbound/${contactId}/${Date.now()}_${fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;

    const { error: upErr } = await admin.storage
      .from('whatsapp-media')
      .upload(storagePath, buf, { contentType: meta.mime_type, upsert: false });

    if (!upErr) {
      await admin.from('message_attachments').insert({
        message_id: messageId,
        media_id: mediaObj.id,
        storage_bucket: 'whatsapp-media',
        storage_path: storagePath,
        mime_type: meta.mime_type,
        file_name: fileName,
        file_size: meta.file_size,
        sha256: mediaObj.sha256 ?? meta.sha256 ?? null,
      });
    }
  } catch {
    // Non-blocking media download
  }
}
