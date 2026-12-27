'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, Play, Pause, XCircle } from 'lucide-react';
import { formatCurrencyINR, formatDateTimeIST } from '@/lib/utils';
import { Badge, Button, Card, EmptyState } from '@/components/ui/primitives';

interface CampaignRow {
  id: string;
  name: string;
  category: string;
  status: string;
  eligible_recipients: number;
  skipped_recipients: number;
  sent_count: number;
  delivered_count: number;
  read_count: number;
  failed_count: number;
  estimated_cost_inr: number;
  scheduled_at: string | null;
  created_at: string;
  templates?: { name: string; language: string } | null;
}

export default function CampaignsPage() {
  const queryClient = useQueryClient();

  const { data: campaigns = [], isLoading } = useQuery<CampaignRow[]>({
    queryKey: ['campaigns'],
    queryFn: async () => {
      const res = await fetch('/api/campaigns');
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      return json.data;
    },
  });

  const triggerAction = async (id: string, action: 'start' | 'pause' | 'resume' | 'cancel') => {
    const res = await fetch(`/api/campaigns/${id}/${action}`, { method: 'POST' });
    const json = await res.json();
    if (!json.ok) return toast.error(json.error);
    toast.success(`Campaign ${action}ed`);
    queryClient.invalidateQueries({ queryKey: ['campaigns'] });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">Campaigns</h1>
          <p className="text-xs text-[var(--muted-foreground)]">
            Consent-verified bulk WhatsApp broadcasts & festival campaigns
          </p>
        </div>
        <Link href="/campaigns/new">
          <Button size="sm">
            <Plus className="h-4 w-4" /> New Campaign
          </Button>
        </Link>
      </div>

      {isLoading ? (
        <Card className="p-8 text-center text-xs text-[var(--muted-foreground)]">Loading campaigns...</Card>
      ) : campaigns.length === 0 ? (
        <EmptyState
          title="No campaigns yet"
          description="Create a festival greeting, consultation invite, or project announcement campaign."
          action={
            <Link href="/campaigns/new">
              <Button size="sm">Create Campaign</Button>
            </Link>
          }
        />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--muted-foreground)]">
              <tr>
                <th className="px-4 py-2.5 font-medium">Campaign</th>
                <th className="px-4 py-2.5 font-medium">Template</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">Eligible / Skipped</th>
                <th className="px-4 py-2.5 font-medium">Est. Cost</th>
                <th className="px-4 py-2.5 font-medium">Created</th>
                <th className="px-4 py-2.5 text-right font-medium">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {campaigns.map((c) => (
                <tr key={c.id} className="hover:bg-[var(--surface-muted)]/50">
                  <td className="px-4 py-2.5 font-medium">
                    <Link href={`/campaigns/${c.id}`} className="hover:underline text-[#CA8A04] dark:text-[#EAB308]">
                      {c.name}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5 font-mono">{c.templates?.name ?? '—'}</td>
                  <td className="px-4 py-2.5">
                    <Badge
                      variant={
                        c.status === 'completed'
                          ? 'success'
                          : c.status === 'running'
                            ? 'accent'
                            : c.status === 'failed' || c.status === 'cancelled'
                              ? 'danger'
                              : 'outline'
                      }
                    >
                      {c.status.toUpperCase()}
                    </Badge>
                  </td>
                  <td className="px-4 py-2.5">
                    {c.eligible_recipients} eligible / {c.skipped_recipients} skipped
                  </td>
                  <td className="px-4 py-2.5">{formatCurrencyINR(Number(c.estimated_cost_inr ?? 0))}</td>
                  <td className="px-4 py-2.5 text-[var(--muted-foreground)]">{formatDateTimeIST(c.created_at)}</td>
                  <td className="px-4 py-2.5 text-right space-x-1">
                    {(c.status === 'draft' || c.status === 'scheduled') && (
                      <Button size="sm" variant="whatsapp" onClick={() => triggerAction(c.id, 'start')}>
                        <Play className="h-3.5 w-3.5" /> Start
                      </Button>
                    )}
                    {c.status === 'running' && (
                      <Button size="sm" variant="outline" onClick={() => triggerAction(c.id, 'pause')}>
                        <Pause className="h-3.5 w-3.5" /> Pause
                      </Button>
                    )}
                    {c.status === 'paused' && (
                      <Button size="sm" variant="whatsapp" onClick={() => triggerAction(c.id, 'resume')}>
                        <Play className="h-3.5 w-3.5" /> Resume
                      </Button>
                    )}
                    {['draft', 'scheduled', 'paused'].includes(c.status) && (
                      <Button size="sm" variant="ghost" onClick={() => triggerAction(c.id, 'cancel')}>
                        <XCircle className="h-3.5 w-3.5 text-red-500" />
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
