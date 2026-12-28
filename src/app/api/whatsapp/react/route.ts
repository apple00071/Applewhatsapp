import { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { apiOk, apiError } from '@/lib/api-response';
import { createAdminClient } from '@/lib/supabase/admin';
import { sendReactionMessage } from '@/lib/whatsapp/client';

const ReactSchema = z.object({
  conversationId: z.string().uuid(),
  wamid: z.string().min(1),
  emoji: z.string().min(1).max(8),
});

export async function POST(request: NextRequest) {
  const auth = await requireApiAuth('inbox:reply');
  if (!auth.ok) return auth.response;

  const parsed = ReactSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return apiError('Invalid reaction payload', 400);

  const admin = createAdminClient();
  const { data: conv } = await admin
    .from('conversations')
    .select('contacts(phone_e164)')
    .eq('id', parsed.data.conversationId)
    .single();

  const contact = (Array.isArray(conv?.contacts) ? conv.contacts[0] : conv?.contacts) as { phone_e164?: string } | null;
  if (!contact?.phone_e164) return apiError('Conversation contact not found', 404);

  const res = await sendReactionMessage({
    to: contact.phone_e164,
    messageId: parsed.data.wamid,
    emoji: parsed.data.emoji,
  });

  if (!res.success) return apiError(res.errorMessage ?? 'Reaction failed', 502);
  return apiOk({ reacted: true, emoji: parsed.data.emoji });
}
