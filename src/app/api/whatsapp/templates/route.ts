import { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { apiOk, apiError } from '@/lib/api-response';
import { createAdminClient } from '@/lib/supabase/admin';
import { createMetaTemplate, deleteMetaTemplate, editMetaTemplate } from '@/lib/whatsapp/client';
import { serverEnv } from '@/lib/env';
import { recordAuditLog } from '@/lib/audit';

const CreateTemplateSchema = z.object({
  name: z.string().min(2).max(512).regex(/^[a-z0-9_]+$/, 'Lowercase letters, numbers, underscores only'),
  language: z.string().min(2).default('en'),
  category: z.enum(['MARKETING', 'UTILITY', 'AUTHENTICATION']),
  parameter_format: z.enum(['POSITIONAL', 'NAMED']).optional(),
  components: z.array(z.record(z.string(), z.unknown())).min(1),
});

export async function GET() {
  const auth = await requireApiAuth('templates:view');
  if (!auth.ok) return auth.response;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from('templates')
    .select('*')
    .order('updated_at', { ascending: false });

  if (error) return apiError(error.message, 500);
  return apiOk(data ?? []);
}

export async function POST(request: NextRequest) {
  const auth = await requireApiAuth('templates:write');
  if (!auth.ok) return auth.response;

  const parsed = CreateTemplateSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return apiError('Invalid template payload', 400, parsed.error.flatten());
  }

  const { name, language, category, parameter_format, components } = parsed.data;
  const admin = createAdminClient();

  let metaId: string | null = null;
  let status = 'PENDING';

  if (!serverEnv.app.demoMode && serverEnv.whatsapp.accessToken) {
    try {
      const metaRes = await createMetaTemplate({
        name,
        language,
        category,
        ...(parameter_format ? { parameter_format } : {}),
        components,
      });
      metaId = metaRes.id;
      status = metaRes.status ?? 'PENDING';
    } catch (err) {
      return apiError(err instanceof Error ? err.message : 'Meta rejected template', 502);
    }
  } else if (serverEnv.app.demoMode) {
    metaId = `demo_tpl_${Date.now()}`;
    status = 'APPROVED';
  }

  const { data, error } = await admin
    .from('templates')
    .upsert(
      {
        meta_template_id: metaId,
        name,
        language,
        category,
        status,
        components,
        created_by: auth.ctx.userId,
        last_synced_at: new Date().toISOString(),
      },
      { onConflict: 'name,language' }
    )
    .select('*')
    .single();

  if (error) return apiError(error.message, 500);

  await recordAuditLog({
    actorId: auth.ctx.userId,
    action: 'template.create',
    resourceType: 'template',
    resourceId: data.id,
    metadata: { name, language, category },
  });

  return apiOk(data, 201);
}

const EditTemplateSchema = z.object({
  id: z.string().uuid(),
  meta_template_id: z.string().nullable().optional(),
  category: z.enum(['MARKETING', 'UTILITY', 'AUTHENTICATION']).optional(),
  components: z.array(z.record(z.string(), z.unknown())).min(1),
});

export async function PATCH(request: NextRequest) {
  const auth = await requireApiAuth('templates:write');
  if (!auth.ok) return auth.response;

  const parsed = EditTemplateSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return apiError('Invalid template update payload', 400, parsed.error.flatten());
  }

  const { id, meta_template_id, category, components } = parsed.data;
  const admin = createAdminClient();

  if (!serverEnv.app.demoMode && serverEnv.whatsapp.accessToken && meta_template_id) {
    try {
      await editMetaTemplate(meta_template_id, {
        ...(category ? { category } : {}),
        components,
      });
    } catch (err) {
      return apiError(err instanceof Error ? err.message : 'Meta rejected template edit', 502);
    }
  }

  const { data, error } = await admin
    .from('templates')
    .update({
      ...(category ? { category } : {}),
      components,
      status: serverEnv.app.demoMode ? 'APPROVED' : 'PENDING',
      last_synced_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('*')
    .single();

  if (error) return apiError(error.message, 500);

  await recordAuditLog({
    actorId: auth.ctx.userId,
    action: 'template.edit',
    resourceType: 'template',
    resourceId: id,
  });

  return apiOk(data);
}

export async function DELETE(request: NextRequest) {
  const auth = await requireApiAuth('templates:write');
  if (!auth.ok) return auth.response;

  const name = request.nextUrl.searchParams.get('name');
  const id = request.nextUrl.searchParams.get('id');
  if (!name || !id) return apiError('Template id and name are required', 400);

  if (!serverEnv.app.demoMode && serverEnv.whatsapp.accessToken) {
    try {
      await deleteMetaTemplate(name);
    } catch (err) {
      return apiError(err instanceof Error ? err.message : 'Failed to delete from Meta', 502);
    }
  }

  const admin = createAdminClient();
  const { error } = await admin.from('templates').delete().eq('id', id);
  if (error) return apiError(error.message, 500);

  await recordAuditLog({
    actorId: auth.ctx.userId,
    action: 'template.delete',
    resourceType: 'template',
    resourceId: id,
    metadata: { name },
  });

  return apiOk({ deleted: true });
}
