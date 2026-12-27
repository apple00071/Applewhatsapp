import { createAdminClient } from '@/lib/supabase/admin';
import { sendTemplateMessage } from '@/lib/whatsapp/client';

const PERMANENT_META_ERRORS = new Set(['131026', '131047', '131051', '133010', '131009', '132000']);
const CRITICAL_ACCOUNT_ERRORS = new Set(['131042', '131031', '190', '368']);

export function classifyMetaError(code?: string): 'permanent' | 'critical' | 'transient' {
  if (!code) return 'transient';
  if (CRITICAL_ACCOUNT_ERRORS.has(code)) return 'critical';
  if (PERMANENT_META_ERRORS.has(code)) return 'permanent';
  return 'transient';
}

export async function dispatchCampaignBatch(campaignId: string, batchSize = 50) {
  const admin = createAdminClient();

  const { data: campaign } = await admin
    .from('campaigns')
    .select('*, templates(name, language)')
    .eq('id', campaignId)
    .single();

  if (!campaign || campaign.status !== 'running') {
    return { processed: 0, halted: true, reason: 'Campaign not running' };
  }

  const template = (Array.isArray(campaign.templates) ? campaign.templates[0] : campaign.templates) as {
    name: string;
    language: string;
  };

  const { data: recipients } = await admin
    .from('campaign_recipients')
    .select('*, contacts(opt_out, marketing_consent, display_name)')
    .eq('campaign_id', campaignId)
    .eq('status', 'queued')
    .limit(batchSize);

  if (!recipients || recipients.length === 0) {
    await admin
      .from('campaigns')
      .update({ status: 'completed', completed_at: new Date().toISOString() })
      .eq('id', campaignId);
    return { processed: 0, completed: true };
  }

  let processed = 0;

  for (const rec of recipients) {
    // Re-check pause/cancel before each send
    const { data: fresh } = await admin.from('campaigns').select('status').eq('id', campaignId).single();
    if (fresh?.status !== 'running') {
      return { processed, halted: true, reason: `Campaign ${fresh?.status}` };
    }

    const contact = (Array.isArray(rec.contacts) ? rec.contacts[0] : rec.contacts) as {
      opt_out: boolean;
      marketing_consent: boolean;
      display_name: string;
    } | null;

    if (!contact || contact.opt_out || !contact.marketing_consent) {
      await admin
        .from('campaign_recipients')
        .update({ status: 'skipped', error_message: 'No valid marketing consent or opted out' })
        .eq('id', rec.id);
      continue;
    }

    const vars = (rec.variables as Record<string, string>) ?? {};
    const bodyParams = Object.values(vars).map((v) => ({ type: 'text', text: String(v) }));
    const components = bodyParams.length > 0 ? [{ type: 'body', parameters: bodyParams }] : [];

    const res = await sendTemplateMessage({
      to: rec.phone_e164,
      templateName: template.name,
      languageCode: template.language,
      components,
    });

    if (res.success) {
      await admin
        .from('campaign_recipients')
        .update({
          status: 'accepted',
          wamid: res.wamid ?? null,
          sent_at: new Date().toISOString(),
        })
        .eq('id', rec.id);

      // Also record in conversations & messages so Team Inbox shows campaign outreach
      const now = new Date().toISOString();
      const { data: existingConv } = await admin
        .from('conversations')
        .select('id')
        .eq('contact_id', rec.contact_id)
        .maybeSingle();

      const convId =
        existingConv?.id ??
        (
          await admin
            .from('conversations')
            .insert({ contact_id: rec.contact_id, status: 'open' })
            .select('id')
            .single()
        ).data?.id;

      if (convId) {
        await admin.from('messages').insert({
          conversation_id: convId,
          contact_id: rec.contact_id,
          wamid: res.wamid ?? null,
          direction: 'outbound',
          source: 'campaign',
          message_type: 'template',
          body: `Campaign template: ${template.name}`,
          template_name: template.name,
          template_language: template.language,
          status: 'accepted',
          campaign_id: campaignId,
          status_updated_at: now,
        });
        await admin
          .from('conversations')
          .update({ last_message_at: now, last_message_preview: `Template: ${template.name}` })
          .eq('id', convId);
      }

      processed++;
    } else {
      const kind = classifyMetaError(res.errorCode);
      await admin
        .from('campaign_recipients')
        .update({
          status: 'failed',
          error_code: res.errorCode ?? null,
          error_message: res.errorMessage ?? 'Delivery failed',
          retry_count: (rec.retry_count ?? 0) + 1,
        })
        .eq('id', rec.id);

      if (kind === 'critical') {
        await admin
          .from('campaigns')
          .update({
            status: 'paused',
            pause_reason: `Auto-paused on critical Meta error ${res.errorCode}: ${res.errorMessage}`,
          })
          .eq('id', campaignId);
        return { processed, halted: true, reason: 'Critical Meta account/payment error' };
      }
    }
  }

  return { processed, completed: false };
}
