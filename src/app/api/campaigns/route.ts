import { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { apiOk, apiError } from '@/lib/api-response';
import { createAdminClient } from '@/lib/supabase/admin';
import { recordAuditLog } from '@/lib/audit';

const CreateCampaignSchema = z.object({
  name: z.string().min(2),
  description: z.string().optional(),
  category: z.string().default('promotional'),
  templateId: z.string().uuid(),
  recipientIds: z.array(z.string().uuid()).min(1),
  variableMapping: z.record(z.string(), z.string()).default({}),
  scheduledAt: z.string().nullable().optional(),
  batchSize: z.number().int().min(10).max(250).default(50),
});

export async function GET() {
  const auth = await requireApiAuth('campaigns:view');
  if (!auth.ok) return auth.response;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from('campaigns')
    .select('*, templates(name, language, category, status)')
    .order('created_at', { ascending: false });

  if (error) return apiError(error.message, 500);
  return apiOk(data ?? []);
}

export async function POST(request: NextRequest) {
  const auth = await requireApiAuth('campaigns:write');
  if (!auth.ok) return auth.response;

  const parsed = CreateCampaignSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return apiError('Invalid campaign payload', 400, parsed.error.flatten());
  }

  const input = parsed.data;
  const admin = createAdminClient();

  // Verify template is approved
  const { data: tpl } = await admin
    .from('templates')
    .select('id, status, category')
    .eq('id', input.templateId)
    .single();

  if (!tpl || tpl.status !== 'APPROVED') {
    return apiError('Only APPROVED Meta templates can be used for campaigns.', 400);
  }

  // Filter eligible recipients (must have marketing_consent and not opt_out)
  const uniqueIds = Array.from(new Set(input.recipientIds));
  const { data: contacts } = await admin
    .from('contacts')
    .select('id, phone_e164, display_name, first_name, location, bhk_config, marketing_consent, opt_out')
    .in('id', uniqueIds);

  const eligible = (contacts ?? []).filter((c) => c.marketing_consent && !c.opt_out);
  const skippedCount = uniqueIds.length - eligible.length;

  // Estimate cost using configured pricing
  const { data: pricingRow } = await admin
    .from('app_settings')
    .select('value')
    .eq('key', 'pricing')
    .maybeSingle();
  const rates = (pricingRow?.value as Record<string, number> | undefined) ?? {};
  const ratePerMsg =
    tpl.category === 'UTILITY'
      ? (rates.utility_rate ?? 0.125)
      : tpl.category === 'AUTHENTICATION'
        ? (rates.authentication_rate ?? 0.125)
        : (rates.marketing_rate ?? 0.88);

  const estimatedCost = Number((eligible.length * ratePerMsg).toFixed(4));
  const status = input.scheduledAt ? 'scheduled' : 'draft';

  const { data: campaign, error: campErr } = await admin
    .from('campaigns')
    .insert({
      name: input.name,
      description: input.description ?? null,
      category: input.category,
      template_id: input.templateId,
      variable_mapping: input.variableMapping,
      status,
      scheduled_at: input.scheduledAt ?? null,
      timezone: 'Asia/Kolkata',
      batch_size: input.batchSize,
      total_recipients: uniqueIds.length,
      eligible_recipients: eligible.length,
      skipped_recipients: skippedCount,
      estimated_cost_inr: estimatedCost,
      idempotency_key: `camp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      created_by: auth.ctx.userId,
    })
    .select('*')
    .single();

  if (campErr || !campaign) {
    return apiError(campErr?.message ?? 'Failed to create campaign', 500);
  }

  if (eligible.length > 0) {
    const mapping = input.variableMapping ?? {};
    const recipientRows = eligible.map((c) => {
      const resolvedVars: Record<string, string> = {};
      const keys = Object.keys(mapping);
      if (keys.length === 0) {
        resolvedVars['1'] = c.first_name || c.display_name || 'Customer';
      } else {
        for (const k of keys) {
          const source = mapping[k];
          if (source === 'first_name') resolvedVars[k] = c.first_name || c.display_name || 'Customer';
          else if (source === 'display_name') resolvedVars[k] = c.display_name || 'Customer';
          else if (source === 'location') resolvedVars[k] = c.location || 'Hyderabad';
          else if (source === 'bhk_config') resolvedVars[k] = c.bhk_config || 'Home';
          else resolvedVars[k] = source || 'Customer';
        }
      }
      return {
        campaign_id: campaign.id,
        contact_id: c.id,
        phone_e164: c.phone_e164,
        variables: resolvedVars,
        status: 'queued',
        idempotency_key: `cr_${campaign.id}_${c.id}`,
      };
    });

    await admin.from('campaign_recipients').insert(recipientRows);
  }

  await recordAuditLog({
    actorId: auth.ctx.userId,
    action: 'campaign.create',
    resourceType: 'campaign',
    resourceId: campaign.id,
    metadata: { name: campaign.name, eligible: eligible.length, skipped: skippedCount },
  });

  return apiOk(campaign, 201);
}
