import { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { apiOk, apiError } from '@/lib/api-response';
import { createAdminClient } from '@/lib/supabase/admin';

const QuickReplySchema = z.object({
  shortcut: z.string().min(2).max(40),
  title: z.string().min(2).max(100),
  body: z.string().min(1).max(4096),
  category: z.string().default('general'),
});

export async function GET() {
  const auth = await requireApiAuth('inbox:view');
  if (!auth.ok) return auth.response;

  const admin = createAdminClient();
  const { data, error } = await admin.from('quick_replies').select('*').order('shortcut');
  if (error) return apiError(error.message, 500);
  return apiOk(data ?? []);
}

export async function POST(request: NextRequest) {
  const auth = await requireApiAuth('inbox:reply');
  if (!auth.ok) return auth.response;

  const parsed = QuickReplySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return apiError('Invalid quick reply', 400, parsed.error.flatten());

  const shortcut = parsed.data.shortcut.startsWith('/')
    ? parsed.data.shortcut
    : `/${parsed.data.shortcut}`;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from('quick_replies')
    .upsert(
      {
        shortcut,
        title: parsed.data.title,
        body: parsed.data.body,
        category: parsed.data.category,
        created_by: auth.ctx.userId,
      },
      { onConflict: 'shortcut' }
    )
    .select('*')
    .single();
  if (error) return apiError(error.message, 500);
  return apiOk(data, 201);
}

export async function DELETE(request: NextRequest) {
  const auth = await requireApiAuth('inbox:reply');
  if (!auth.ok) return auth.response;

  const id = request.nextUrl.searchParams.get('id');
  if (!id) return apiError('Quick reply id is required', 400);

  const admin = createAdminClient();
  const { error } = await admin.from('quick_replies').delete().eq('id', id);
  if (error) return apiError(error.message, 500);
  return apiOk({ deleted: true });
}
