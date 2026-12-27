'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ExternalLink, Save } from 'lucide-react';
import { formatCurrencyINR } from '@/lib/utils';
import { Button, Card, Input } from '@/components/ui/primitives';

export default function UsageCostsPage() {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: ['usage-costs'],
    queryFn: async () => {
      const res = await fetch('/api/usage');
      const json = await res.json();
      return json.ok ? json.data : null;
    },
  });

  const [draftRates, setDraftRates] = useState<Partial<{
    marketing_rate: number;
    utility_rate: number;
    authentication_rate: number;
    service_rate: number;
  }>>({});

  const rates = {
    marketing_rate: draftRates.marketing_rate ?? Number(data?.pricing?.marketing_rate ?? 0.88),
    utility_rate: draftRates.utility_rate ?? Number(data?.pricing?.utility_rate ?? 0.125),
    authentication_rate: draftRates.authentication_rate ?? Number(data?.pricing?.authentication_rate ?? 0.125),
    service_rate: draftRates.service_rate ?? Number(data?.pricing?.service_rate ?? 0),
  };

  const handleSaveRates = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/usage', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(rates),
    });
    const json = await res.json();
    if (!json.ok) return toast.error(json.error);
    toast.success('Estimated pricing rates updated');
    setDraftRates({});
    queryClient.invalidateQueries({ queryKey: ['usage-costs'] });
  };

  const records = (data?.records ?? []) as Array<{
    id: string;
    date: string;
    category: string;
    sent_count: number;
    delivered_count: number;
    estimated_cost_inr: number;
  }>;

  const totalSpend = records.reduce((acc, r) => acc + Number(r.estimated_cost_inr ?? 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Usage & Estimated Costs</h1>
          <p className="text-xs text-[var(--muted-foreground)]">
            Estimated messaging spend based on configurable Meta India rates. Actual billing is managed in Meta Billing Hub.
          </p>
        </div>
        <a
          href="https://business.facebook.com/billing_hub"
          target="_blank"
          rel="noreferrer"
        >
          <Button variant="outline" size="sm">
            <ExternalLink className="h-4 w-4" /> Open Meta Billing Hub
          </Button>
        </a>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="text-sm font-semibold mb-3">Configurable Meta Pricing Rates (INR)</h2>
          <form onSubmit={handleSaveRates} className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="mb-1 block">Marketing (per msg)</label>
              <Input
                type="number"
                step="0.001"
                value={rates.marketing_rate}
                onChange={(e) => setDraftRates({ ...draftRates, marketing_rate: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="mb-1 block">Utility (per msg)</label>
              <Input
                type="number"
                step="0.001"
                value={rates.utility_rate}
                onChange={(e) => setDraftRates({ ...draftRates, utility_rate: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="mb-1 block">Authentication (per msg)</label>
              <Input
                type="number"
                step="0.001"
                value={rates.authentication_rate}
                onChange={(e) => setDraftRates({ ...draftRates, authentication_rate: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="mb-1 block">Service Window (per msg)</label>
              <Input
                type="number"
                step="0.001"
                value={rates.service_rate}
                onChange={(e) => setDraftRates({ ...draftRates, service_rate: Number(e.target.value) })}
              />
            </div>
            <div className="col-span-2 flex justify-end">
              <Button type="submit" size="sm">
                <Save className="h-3.5 w-3.5" /> Save Rates
              </Button>
            </div>
          </form>
        </Card>

        <Card className="p-4 flex flex-col justify-center">
          <div className="text-xs text-[var(--muted-foreground)]">Total Estimated Spend (Recorded)</div>
          <div className="mt-1 text-3xl font-semibold">{formatCurrencyINR(totalSpend)}</div>
          <p className="mt-2 text-xs text-[var(--muted-foreground)]">
            Costs shown here are estimates only. Refer to Meta Business Suite Billing Hub for official invoices.
          </p>
        </Card>
      </div>
    </div>
  );
}
