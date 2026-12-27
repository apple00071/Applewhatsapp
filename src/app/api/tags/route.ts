import { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { apiOk, apiError } from '@/lib/api-response';
import { createAdminClient } from '@/lib/supabase/admin';

const CreateTagSchema = z.object({
  name: z.string().min(1).max(64),
  color: z.string().default('#EAB308'),
});

const BulkAssignSchema = z.object({
  action: z.literal('bulk_assign'),
  tagId: z.string().uuid(),
  contactIds: z.array(z.string().uuid()).min(1),
});

export async function GET() {
  const auth = await requireApiAuth('contacts:view');
  if (!auth.ok) return auth.response;

  const admin = createAdminClient();
  const { data, error } = await admin.from('tags').select('*').order('name');
  if (error) return apiError(error.message, 500);
  return apiOk(data ?? []);
}

export async function POST(request: NextRequest) {
  const auth = await requireApiAuth('contacts:write');
  if (!auth.ok) return auth.response;

  const raw = await request.json().catch(() => ({}));
  const bulkParsed = BulkAssignSchema.safeParse(raw);
  const admin = createAdminClient();

  if (bulkParsed.success) {
    const rows = bulkParsed.data.contactIds.map((contact_id) => ({
      contact_id,
      tag_id: bulkParsed.data.tagId,
    }));
    const { error } = await admin
      .from('contact_tags')
      .upsert(rows, { onConflict: 'contact_id,tag_id' });
    if (error) return apiError(error.message, 500);
    return apiOk({ assigned: rows.length });
  }

  const parsed = CreateTagSchema.safeParse(raw);
  if (!parsed.success) return apiError('Invalid tag payload', 400, parsed.error.flatten());

  const { data, error } = await admin
    .from('tags')
    .insert({ name: parsed.data.name.trim(), color: parsed.data.color })
    .select('*')
    .single();
  if (error) return apiError(error.message, 500);
  return apiOk(data, 201);
}

export async function DELETE(request: NextRequest) {
  const auth = await requireApiAuth('contacts:write');
  if (!auth.ok) return auth.response;

  const id = request.nextUrl.searchParams.get('id');
  if (!id) return apiError('Tag id is required', 400);

  const admin = createAdminClient();
  const { error } = await admin.from('tags').delete().eq('id', id);
  if (error) return apiError(error.message, 500);
  return apiOk({ deleted: true });
}
