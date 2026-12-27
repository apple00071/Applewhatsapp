import { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { apiOk, apiError } from '@/lib/api-response';
import { createAdminClient } from '@/lib/supabase/admin';
import { normalizePhoneE164 } from '@/lib/phone';
import { recordAuditLog } from '@/lib/audit';

const ImportRowSchema = z.object({
  display_name: z.string().optional(),
  first_name: z.string().optional(),
  last_name: z.string().optional(),
  phone: z.string(),
  email: z.string().optional(),
  location: z.string().optional(),
  property_type: z.string().optional(),
  bhk_config: z.string().optional(),
  interior_requirements: z.string().optional(),
  budget_range: z.string().optional(),
  lead_source: z.string().optional(),
});

const ImportPayloadSchema = z.object({
  rows: z.array(ImportRowSchema).min(1).max(2000),
});

export async function POST(request: NextRequest) {
  const auth = await requireApiAuth('contacts:import');
  if (!auth.ok) return auth.response;

  const parsed = ImportPayloadSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return apiError('Invalid import payload', 400, parsed.error.flatten());
  }

  const admin = createAdminClient();
  const { data: existingContacts } = await admin.from('contacts').select('phone_e164');
  const existingSet = new Set((existingContacts ?? []).map((c) => c.phone_e164));

  const seenInBatch = new Set<string>();
  const toInsert: Record<string, unknown>[] = [];
  const errors: Array<{ row: number; phone: string; reason: string }> = [];
  let duplicates = 0;

  parsed.data.rows.forEach((row, idx) => {
    const norm = normalizePhoneE164(row.phone);
    if (!norm.valid || !norm.e164) {
      errors.push({ row: idx + 1, phone: row.phone, reason: norm.error ?? 'Invalid phone' });
      return;
    }

    if (existingSet.has(norm.e164) || seenInBatch.has(norm.e164)) {
      duplicates++;
      return;
    }

    seenInBatch.add(norm.e164);
    const fullName =
      row.display_name?.trim() ||
      [row.first_name, row.last_name].filter(Boolean).join(' ').trim() ||
      norm.e164;

    // Never automatically mark imported contacts as opted in
    toInsert.push({
      first_name: row.first_name?.trim() || null,
      last_name: row.last_name?.trim() || null,
      display_name: fullName,
      phone_e164: norm.e164,
      email: row.email?.trim() || null,
      location: row.location?.trim() || null,
      property_type: row.property_type?.trim() || null,
      bhk_config: row.bhk_config?.trim() || null,
      interior_requirements: row.interior_requirements?.trim() || null,
      budget_range: row.budget_range?.trim() || null,
      lead_source: row.lead_source?.trim() || 'csv_import',
      marketing_consent: false,
      created_by: auth.ctx.userId,
    });
  });

  let insertedCount = 0;
  if (toInsert.length > 0) {
    const { data, error } = await admin.from('contacts').insert(toInsert).select('id');
    if (error) return apiError(error.message, 500);
    insertedCount = data?.length ?? 0;
  }

  await recordAuditLog({
    actorId: auth.ctx.userId,
    action: 'contacts.import',
    resourceType: 'contact',
    metadata: { total: parsed.data.rows.length, insertedCount, duplicates, invalid: errors.length },
  });

  return apiOk({
    total: parsed.data.rows.length,
    imported: insertedCount,
    duplicates,
    invalid: errors.length,
    errors: errors.slice(0, 100),
  });
}
