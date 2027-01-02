import { NextRequest } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { apiOk, apiError } from '@/lib/api-response';
import { createAdminClient } from '@/lib/supabase/admin';

export async function GET(request: NextRequest) {
  const auth = await requireApiAuth('inbox:view');
  if (!auth.ok) return auth.response;

  const { searchParams } = request.nextUrl;
  const conversationId = searchParams.get('conversationId');
  const filter = searchParams.get('filter') ?? 'all';
  const q = searchParams.get('q')?.trim() ?? '';

  const admin = createAdminClient();

  if (conversationId) {
    const [{ data: conv, error: convErr }, { data: messages }, { data: notes }] = await Promise.all([
      admin
        .from('conversations')
        .select('*, contacts(*)')
        .eq('id', conversationId)
        .single(),
      admin
        .from('messages')
        .select('*, message_attachments(*)')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: true }),
      admin
        .from('internal_notes')
        .select('*, profiles:author_id(full_name)')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: true }),
    ]);

    if (convErr || !conv) return apiError('Conversation not found', 404);
    if (auth.ctx.role === 'SALES_EXECUTIVE' && conv.assigned_to !== auth.ctx.userId) {
      return apiError('Forbidden: conversation is not assigned to you', 403);
    }

    // Clear unread count when opened
    if (conv.unread_count > 0) {
      await admin.from('conversations').update({ unread_count: 0 }).eq('id', conversationId);
    }

    // Batch-sign media attachment URLs so images render immediately in Team Inbox
    const msgs = messages ?? [];
    const paths: string[] = [];
    for (const m of msgs) {
      const atts = (m as { message_attachments?: Array<{ storage_path?: string | null }> }).message_attachments ?? [];
      for (const a of atts) {
        if (a.storage_path) paths.push(a.storage_path);
      }
    }
    if (paths.length > 0) {
      const { data: signedList } = await admin.storage.from('whatsapp-media').createSignedUrls(paths, 3600);
      const urlMap = new Map((signedList ?? []).map((s) => [s.path, s.signedUrl]));
      for (const m of msgs) {
        const atts = (m as { message_attachments?: Array<{ storage_path?: string | null; signed_url?: string | null }> }).message_attachments ?? [];
        for (const a of atts) {
          if (a.storage_path) a.signed_url = urlMap.get(a.storage_path) ?? null;
        }
      }
    }

    return apiOk({ conversation: conv, messages: msgs, notes: notes ?? [] });
  }

  let query = admin
    .from('conversations')
    .select('*, contacts(id, display_name, phone_e164, location, bhk_config, opt_out, marketing_consent, crm_lead_id), profiles:assigned_to(id, full_name)')
    .order('last_message_at', { ascending: false, nullsFirst: false })
    .limit(100);

  if (auth.ctx.role === 'SALES_EXECUTIVE') {
    query = query.eq('assigned_to', auth.ctx.userId);
  }

  if (filter === 'unread') query = query.gt('unread_count', 0);
  else if (filter === 'mine') query = query.eq('assigned_to', auth.ctx.userId);
  else if (filter === 'unassigned') query = query.is('assigned_to', null);
  else if (['open', 'pending', 'resolved', 'archived'].includes(filter)) {
    query = query.eq('status', filter);
  }

  const { data, error } = await query;
  if (error) return apiError(error.message, 500);

  const items = (data ?? []).filter((c) => {
    if (!q) return true;
    const contact = Array.isArray(c.contacts) ? c.contacts[0] : c.contacts;
    const hay = `${contact?.display_name ?? ''} ${contact?.phone_e164 ?? ''} ${c.last_message_preview ?? ''}`.toLowerCase();
    return hay.includes(q.toLowerCase());
  });

  return apiOk(items);
}

export async function POST(request: NextRequest) {
  const auth = await requireApiAuth('inbox:reply');
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => ({}))) as {
    action?: 'note' | 'start_conversation';
    conversationId?: string;
    contactId?: string;
    note?: string;
  };

  const admin = createAdminClient();

  if (body.action === 'note') {
    if (!body.conversationId || !body.note?.trim()) {
      return apiError('conversationId and note are required', 400);
    }
    const { data, error } = await admin
      .from('internal_notes')
      .insert({
        conversation_id: body.conversationId,
        author_id: auth.ctx.userId,
        body: body.note.trim(),
      })
      .select('*, profiles:author_id(full_name)')
      .single();
    if (error) return apiError(error.message, 500);
    return apiOk(data, 201);
  }

  if (body.action === 'start_conversation') {
    if (!body.contactId) return apiError('contactId is required', 400);
    const { data: existing } = await admin
      .from('conversations')
      .select('*')
      .eq('contact_id', body.contactId)
      .maybeSingle();

    if (existing) return apiOk(existing);

    const { data, error } = await admin
      .from('conversations')
      .insert({
        contact_id: body.contactId,
        assigned_to: auth.ctx.userId,
        status: 'open',
      })
      .select('*')
      .single();
    if (error) return apiError(error.message, 500);
    return apiOk(data, 201);
  }

  return apiError('Unsupported action', 400);
}

export async function PATCH(request: NextRequest) {
  const auth = await requireApiAuth('inbox:reply');
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => ({}))) as {
    conversationId?: string;
    status?: string;
    assigned_to?: string | null;
    automation_paused?: boolean;
  };

  if (!body.conversationId) return apiError('conversationId is required', 400);

  const updates: Record<string, unknown> = {};
  if (body.status) updates.status = body.status;
  if ('assigned_to' in body) updates.assigned_to = body.assigned_to;
  if (typeof body.automation_paused === 'boolean') {
    updates.automation_paused = body.automation_paused;
    updates.automation_paused_by = body.automation_paused ? auth.ctx.userId : null;
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from('conversations')
    .update(updates)
    .eq('id', body.conversationId)
    .select('*')
    .single();

  if (error) return apiError(error.message, 500);

  if ('assigned_to' in body) {
    await admin.from('conversation_assignments').insert({
      conversation_id: body.conversationId,
      assigned_to: body.assigned_to ?? null,
      assigned_by: auth.ctx.userId,
    });
  }

  return apiOk(data);
}
