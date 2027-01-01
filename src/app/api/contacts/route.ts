import { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { apiOk, apiError } from '@/lib/api-response';
import { createAdminClient } from '@/lib/supabase/admin';
import { normalizePhoneE164 } from '@/lib/phone';
import { recordAuditLog } from '@/lib/audit';

const ContactSchema = z.object({
  first_name: z.string().optional(),
  last_name: z.string().optional(),
  display_name: z.string().min(1),
  phone: z.string().min(6),
  email: z.string().email().optional().or(z.literal('')),
  location: z.string().optional(),
  property_type: z.string().optional(),
  bhk_config: z.string().optional(),
  interior_requirements: z.string().optional(),
  budget_range: z.string().optional(),
  lead_source: z.string().optional(),
  lead_status: z.string().optional(),
  assigned_to: z.string().uuid().nullable().optional(),
  marketing_consent: z.boolean().default(false),
  consent_source: z.string().optional(),
});

export async function GET(request: NextRequest) {
  const auth = await requireApiAuth('contacts:view');
  if (!auth.ok) return auth.response;

  const { searchParams } = request.nextUrl;
  const q = searchParams.get('q')?.trim() ?? '';
  const optOut = searchParams.get('optOut');
  const tagId = searchParams.get('tagId');
  const page = Math.max(1, Number(searchParams.get('page') ?? '1'));
  const pageSize = Math.min(500, Math.max(10, Number(searchParams.get('pageSize') ?? '25')));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const admin = createAdminClient();
  let tagContactIds: string[] | null = null;
  if (tagId) {
    const { data: tagged } = await admin.from('contact_tags').select('contact_id').eq('tag_id', tagId);
    tagContactIds = (tagged ?? []).map((t) => t.contact_id);
    if (tagContactIds.length === 0) {
      return apiOk({ items: [], total: 0, page, pageSize });
    }
  }

  let query = admin
    .from('contacts')
    .select('*, profiles:assigned_to(id, full_name)', { count: 'exact' })
    .order('updated_at', { ascending: false })
    .range(from, to);

  if (tagContactIds) {
    query = query.in('id', tagContactIds);
  }

  if (auth.ctx.role === 'SALES_EXECUTIVE') {
    query = query.or(`assigned_to.eq.${auth.ctx.userId},assigned_to.is.null`);
  }

  if (q) {
    query = query.or(
      `display_name.ilike.%${q}%,phone_e164.ilike.%${q}%,email.ilike.%${q}%,location.ilike.%${q}%`
    );
  }

  if (optOut === 'true') query = query.eq('opt_out', true);
  if (optOut === 'false') query = query.eq('opt_out', false);

  const { data, count, error } = await query;
  if (error) return apiError(error.message, 500);

  return apiOk({ items: data ?? [], total: count ?? 0, page, pageSize });
}

export async function POST(request: NextRequest) {
  const auth = await requireApiAuth('contacts:write');
  if (!auth.ok) return auth.response;

  const parsed = ContactSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return apiError('Invalid contact data', 400, parsed.error.flatten());
  }

  const input = parsed.data;
  const phone = normalizePhoneE164(input.phone);
  if (!phone.valid || !phone.e164) {
    return apiError(phone.error ?? 'Invalid phone number', 400);
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from('contacts')
    .insert({
      first_name: input.first_name ?? null,
      last_name: input.last_name ?? null,
      display_name: input.display_name,
      phone_e164: phone.e164,
      email: input.email || null,
      location: input.location ?? null,
      property_type: input.property_type ?? null,
      bhk_config: input.bhk_config ?? null,
      interior_requirements: input.interior_requirements ?? null,
      budget_range: input.budget_range ?? null,
      lead_source: input.lead_source ?? 'manual',
      lead_status: input.lead_status ?? 'new',
      assigned_to: input.assigned_to ?? null,
      marketing_consent: input.marketing_consent,
      consent_date: input.marketing_consent ? new Date().toISOString() : null,
      consent_source: input.marketing_consent ? (input.consent_source ?? 'manual_entry') : null,
      created_by: auth.ctx.userId,
    })
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') return apiError('A contact with this phone number already exists', 409);
    return apiError(error.message, 500);
  }

  if (input.marketing_consent) {
    await admin.from('contact_consents').insert({
      contact_id: data.id,
      status: 'opted_in',
      source: input.consent_source ?? 'manual_entry',
      consent_at: new Date().toISOString(),
      created_by: auth.ctx.userId,
    });
  }

  return apiOk(data, 201);
}

export async function PATCH(request: NextRequest) {
  const auth = await requireApiAuth('contacts:write');
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const admin = createAdminClient();

  // Bulk consent update for selected IDs or all non-opted-out contacts
  if (Array.isArray(body.ids) || body.applyToAll === true) {
    const consent = Boolean(body.marketing_consent);
    const patch = {
      marketing_consent: consent,
      ...(consent ? { consent_date: new Date().toISOString(), consent_source: 'bulk_admin_action', opt_out: false } : {}),
    };
    let query = admin.from('contacts').update(patch);
    if (Array.isArray(body.ids) && body.ids.length > 0) {
      query = query.in('id', body.ids as string[]);
    } else {
      query = query.eq('opt_out', false);
    }
    const { error } = await query;
    if (error) return apiError(error.message, 500);
    return apiOk({ updated: true });
  }

  const id = String(body.id ?? '');
  if (!id) return apiError('Contact id is required', 400);

  const updates: Record<string, unknown> = {};
  const allowed = [
    'first_name', 'last_name', 'display_name', 'email', 'location',
    'property_type', 'bhk_config', 'interior_requirements', 'budget_range',
    'lead_source', 'lead_status', 'assigned_to', 'marketing_consent', 'opt_out',
  ];
  for (const key of allowed) {
    if (key in body) updates[key] = body[key];
  }
  if (updates.marketing_consent === true) {
    updates.consent_date = new Date().toISOString();
    updates.opt_out = false;
  }
  if (updates.opt_out === true) {
    updates.opt_out_at = new Date().toISOString();
    updates.marketing_consent = false;
  }

  const { data, error } = await admin.from('contacts').update(updates).eq('id', id).select('*').single();
  if (error) return apiError(error.message, 500);
  return apiOk(data);
}

export async function DELETE(request: NextRequest) {
  const auth = await requireApiAuth('contacts:delete');
  if (!auth.ok) return auth.response;

  const admin = createAdminClient();
  const id = request.nextUrl.searchParams.get('id');

  if (id) {
    const { error } = await admin.from('contacts').delete().eq('id', id);
    if (error) return apiError(error.message, 500);
    await recordAuditLog({
      actorId: auth.ctx.userId,
      action: 'contact.delete',
      resourceType: 'contact',
      resourceId: id,
    });
    return apiOk({ deleted: true });
  }

  const body = (await request.json().catch(() => ({}))) as { ids?: string[] };
  if (!Array.isArray(body.ids) || body.ids.length === 0) {
    return apiError('Contact id or ids[] is required', 400);
  }

  const { error } = await admin.from('contacts').delete().in('id', body.ids);
  if (error) return apiError(error.message, 500);

  await recordAuditLog({
    actorId: auth.ctx.userId,
    action: 'contact.bulk_delete',
    resourceType: 'contact',
    metadata: { count: body.ids.length },
  });

  return apiOk({ deleted: body.ids.length });
}
