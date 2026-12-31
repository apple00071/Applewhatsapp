import { NextRequest } from 'next/server';
import { tasks } from '@trigger.dev/sdk/v3';
import { requireApiAuth } from '@/lib/auth';
import { apiOk, apiError } from '@/lib/api-response';
import { createAdminClient } from '@/lib/supabase/admin';
import { dispatchCampaignBatch } from '@/lib/campaigns/dispatch';
import { serverEnv } from '@/lib/env';
import { recordAuditLog } from '@/lib/audit';

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string; action: string }> }
) {
  const auth = await requireApiAuth('campaigns:write');
  if (!auth.ok) return auth.response;

  const { id, action } = await context.params;
  if (!['start', 'pause', 'resume', 'cancel'].includes(action)) {
    return apiError('Invalid campaign action', 400);
  }

  const admin = createAdminClient();
  const { data: campaign, error } = await admin
    .from('campaigns')
    .select('*')
    .eq('id', id)
    .single();

  if (error || !campaign) return apiError('Campaign not found', 404);

  if (action === 'pause') {
    await admin.from('campaigns').update({ status: 'paused', pause_reason: 'Paused by user' }).eq('id', id);
    await recordAuditLog({ actorId: auth.ctx.userId, action: 'campaign.pause', resourceType: 'campaign', resourceId: id });
    return apiOk({ status: 'paused' });
  }

  if (action === 'cancel') {
    await admin.from('campaigns').update({ status: 'cancelled' }).eq('id', id);
    await recordAuditLog({ actorId: auth.ctx.userId, action: 'campaign.cancel', resourceType: 'campaign', resourceId: id });
    return apiOk({ status: 'cancelled' });
  }

  // start or resume
  if (campaign.eligible_recipients === 0) {
    return apiError('Campaign has 0 eligible opted-in recipients.', 400);
  }

  await admin
    .from('campaigns')
    .update({
      status: 'running',
      pause_reason: null,
      started_at: campaign.started_at ?? new Date().toISOString(),
    })
    .eq('id', id);

  let triggerRunId: string | null = null;
  if (serverEnv.app.triggerSecretKey) {
    try {
      const handle = await tasks.trigger('campaign-dispatch', {
        campaignId: id,
        batchSize: campaign.batch_size ?? 50,
      });
      triggerRunId = handle.id;
      await admin.from('campaigns').update({ trigger_run_id: triggerRunId }).eq('id', id);
    } catch {
      // Fallback to first-batch inline dispatch if Trigger.dev worker is not yet deployed
      await dispatchCampaignBatch(id, campaign.batch_size ?? 50);
    }
  } else {
    // Dispatch batches inline when Trigger.dev is not configured (covers up to TIER_250 cleanly)
    let safetyLoops = 0;
    while (safetyLoops < 10) {
      safetyLoops++;
      const res = await dispatchCampaignBatch(id, campaign.batch_size ?? 50);
      if (res.completed || res.halted || res.processed === 0) break;
    }
  }

  await recordAuditLog({
    actorId: auth.ctx.userId,
    action: `campaign.${action}`,
    resourceType: 'campaign',
    resourceId: id,
    metadata: { triggerRunId },
  });

  return apiOk({ status: 'running', triggerRunId });
}
