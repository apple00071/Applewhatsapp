import { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { apiOk, apiError, checkRateLimit } from '@/lib/api-response';
import { createAdminClient } from '@/lib/supabase/admin';
import { getServiceWindowStatus } from '@/lib/whatsapp/window';
import {
  sendTextMessage,
  sendTemplateMessage,
  sendMediaMessage,
  sendInteractiveButtons,
} from '@/lib/whatsapp/client';

const SendMessageSchema = z.object({
  conversationId: z.string().uuid(),
  type: z.enum(['text', 'template', 'image', 'video', 'document', 'audio', 'interactive']),
  body: z.string().optional(),
  replyToWamid: z.string().optional(),
  templateName: z.string().optional(),
  templateLanguage: z.string().default('en'),
  templateComponents: z.array(z.unknown()).optional(),
  mediaId: z.string().optional(),
  mediaLink: z.string().url().optional(),
  storagePath: z.string().optional(),
  mimeType: z.string().optional(),
  filename: z.string().optional(),
  buttons: z.array(z.object({ id: z.string(), title: z.string() })).optional(),
});

export async function POST(request: NextRequest) {
  const auth = await requireApiAuth('inbox:reply');
  if (!auth.ok) return auth.response;

  if (!checkRateLimit(`send:${auth.ctx.userId}`, 60, 60_000)) {
    return apiError('Rate limit exceeded. Please wait a moment.', 429);
  }

  const parsed = SendMessageSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return apiError('Invalid message payload', 400, parsed.error.flatten());
  }

  const input = parsed.data;
  const admin = createAdminClient();

  const { data: conv, error: convErr } = await admin
    .from('conversations')
    .select('id, contact_id, last_customer_message_at, contacts(id, phone_e164, opt_out)')
    .eq('id', input.conversationId)
    .single();

  if (convErr || !conv) {
    return apiError('Conversation not found', 404);
  }

  const contact = (Array.isArray(conv.contacts) ? conv.contacts[0] : conv.contacts) as {
    id: string;
    phone_e164: string;
    opt_out: boolean;
  } | null;

  if (!contact) {
    return apiError('Contact not found', 404);
  }

  if (contact.opt_out && input.type === 'template') {
    return apiError('Contact has opted out of marketing communications.', 403);
  }

  // Server-side 24-hour customer service window enforcement
  const windowStatus = getServiceWindowStatus(conv.last_customer_message_at);
  if (input.type !== 'template' && !windowStatus.isOpen) {
    return apiError(
      '24-hour customer service window has expired. Only an approved template message can be sent.',
      403
    );
  }

  let result;
  if (input.type === 'text') {
    if (!input.body?.trim()) return apiError('Message body is required', 400);
    result = await sendTextMessage({
      to: contact.phone_e164,
      body: input.body.trim(),
      replyToWamid: input.replyToWamid,
    });
  } else if (input.type === 'template') {
    if (!input.templateName) return apiError('Template name is required', 400);
    result = await sendTemplateMessage({
      to: contact.phone_e164,
      templateName: input.templateName,
      languageCode: input.templateLanguage,
      components: input.templateComponents,
    });
  } else if (input.type === 'interactive') {
    if (!input.body || !input.buttons?.length) {
      return apiError('Interactive body and buttons are required', 400);
    }
    result = await sendInteractiveButtons({
      to: contact.phone_e164,
      body: input.body,
      buttons: input.buttons,
    });
  } else {
    result = await sendMediaMessage({
      to: contact.phone_e164,
      type: input.type,
      mediaId: input.mediaId,
      link: input.mediaLink,
      caption: input.body,
      filename: input.filename,
    });
  }

  const now = new Date().toISOString();
  const preview =
    input.body?.slice(0, 140) ||
    (input.templateName ? `Template: ${input.templateName}` : `[${input.type}]`);

  const { data: savedMsg, error: insertErr } = await admin
    .from('messages')
    .insert({
      conversation_id: conv.id,
      contact_id: contact.id,
      wamid: result.wamid ?? null,
      direction: 'outbound',
      source: 'cloud_api',
      message_type: input.type,
      body: input.body ?? preview,
      template_name: input.templateName ?? null,
      template_language: input.type === 'template' ? input.templateLanguage : null,
      status: result.success ? 'accepted' : 'failed',
      error_code: result.errorCode ?? null,
      error_message: result.errorMessage ?? null,
      sent_by: auth.ctx.userId,
      status_updated_at: now,
    })
    .select('*')
    .single();

  if (insertErr) {
    return apiError(insertErr.message, 500);
  }

  if (savedMsg?.id && input.storagePath) {
    await admin.from('message_attachments').insert({
      message_id: savedMsg.id,
      media_id: input.mediaId ?? null,
      storage_bucket: 'whatsapp-media',
      storage_path: input.storagePath,
      mime_type: input.mimeType ?? null,
      file_name: input.filename ?? null,
    });
  }

  await admin
    .from('conversations')
    .update({
      last_message_at: now,
      last_message_preview: preview,
      unread_count: 0,
    })
    .eq('id', conv.id);

  if (!result.success) {
    return apiError(result.errorMessage ?? 'Meta API rejected the message', 502, {
      message: savedMsg,
      errorCode: result.errorCode,
    });
  }

  return apiOk({ message: savedMsg, demo: Boolean(result.demo) });
}
