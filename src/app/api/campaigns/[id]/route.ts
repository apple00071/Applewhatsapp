import { NextRequest } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { apiOk, apiError } from '@/lib/api-response';
import { createAdminClient } from '@/lib/supabase/admin';
import { classifyMetaError, dispatchCampaignBatch } from '@/lib/campaigns/dispatch';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth('campaigns:view');
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const admin = createAdminClient();

  const [{ data: campaign, error }, { data: recipients }] = await Promise.all([
    admin.from('campaigns').select('*, templates(name, language, category)').eq('id', id).single(),
    admin
      .from('campaign_recipients')
      .select('*, contacts(display_name, phone_e164)')
      .eq('campaign_id', id)
      .order('updated_at', { ascending: false })
      .limit(500),
  ]);

  if (error || !campaign) return apiError('Campaign not found', 404);
  return apiOk({ campaign, recipients: recipients ?? [] });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth('campaigns:write');
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as { action?: 'retry_failed' | 'duplicate' };
  const admin = createAdminClient();

  if (body.action === 'retry_failed') {
    const { data: failed } = await admin
      .from('campaign_recipients')
      .select('id, error_code')
      .eq('campaign_id', id)
      .eq('status', 'failed');

    const retryableIds = (failed ?? [])
      .filter((r) => classifyMetaError(r.error_code ?? undefined) === 'transient')
      .map((r) => r.id);

    if (retryableIds.length === 0) {
      return apiError('No transient failed recipients eligible for retry.', 400);
    }

    await admin
      .from('campaign_recipients')
      .update({ status: 'queued', error_code: null, error_message: null })
      .in('id', retryableIds);

    await admin.from('campaigns').update({ status: 'running' }).eq('id', id);
    await dispatchCampaignBatch(id, retryableIds.length);
    return apiOk({ retried: retryableIds.length });
  }

  if (body.action === 'duplicate') {
    const { data: orig } = await admin.from('campaigns').select('*').eq('id', id).single();
    if (!orig) return apiError('Campaign not found', 404);

    const { data: copy, error: copyErr } = await admin
      .from('campaigns')
      .insert({
        name: `${orig.name} (Copy)`,
        description: orig.description,
        category: orig.category,
        template_id: orig.template_id,
        variable_mapping: orig.variable_mapping,
        status: 'draft',
        timezone: orig.timezone,
        batch_size: orig.batch_size,
        idempotency_key: `camp_dup_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        created_by: auth.ctx.userId,
      })
      .select('*')
      .single();
    if (copyErr) return apiError(copyErr.message, 500);
    return apiOk(copy, 201);
  }

  return apiError('Unsupported action', 400);
}
