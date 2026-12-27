import { task, wait } from '@trigger.dev/sdk/v3';
import { dispatchCampaignBatch } from '@/lib/campaigns/dispatch';

export const campaignDispatchTask = task({
  id: 'campaign-dispatch',
  retry: {
    maxAttempts: 5,
    minTimeoutInMs: 2000,
    maxTimeoutInMs: 60000,
    factor: 2,
  },
  run: async (payload: { campaignId: string; batchSize?: number }) => {
    const batchSize = payload.batchSize ?? 50;
    let totalProcessed = 0;

    while (true) {
      const res = await dispatchCampaignBatch(payload.campaignId, batchSize);
      totalProcessed += res.processed;
      if (res.completed || res.halted) {
        return { campaignId: payload.campaignId, totalProcessed, ...res };
      }
      // Controlled pacing between batches to respect Meta throughput limits
      await wait.for({ seconds: 2 });
    }
  },
});
