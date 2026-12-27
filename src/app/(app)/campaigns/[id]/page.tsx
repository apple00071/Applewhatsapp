'use client';

import React from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as XLSX from 'xlsx';
import { toast } from 'sonner';
import { ArrowLeft, Download, RotateCcw, Copy } from 'lucide-react';
import { formatCurrencyINR, formatDateTimeIST } from '@/lib/utils';
import { Badge, Button, Card } from '@/components/ui/primitives';

export default function CampaignReportPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['campaign-report', id],
    queryFn: async () => {
      const res = await fetch(`/api/campaigns/${id}`);
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      return json.data as {
        campaign: {
          id: string;
          name: string;
          status: string;
          estimated_cost_inr: number;
          eligible_recipients: number;
          skipped_recipients: number;
          templates?: { name: string; language: string; category: string };
        };
        recipients: Array<{
          id: string;
          phone_e164: string;
          status: string;
          wamid: string | null;
          error_code: string | null;
          error_message: string | null;
          sent_at: string | null;
          contacts?: { display_name: string };
        }>;
      };
    },
  });

  const handleRetryFailed = async () => {
    const res = await fetch(`/api/campaigns/${id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'retry_failed' }),
    });
    const json = await res.json();
    if (!json.ok) return toast.error(json.error);
    toast.success(`Retried ${json.data.retried} transient failures`);
    queryClient.invalidateQueries({ queryKey: ['campaign-report', id] });
  };

  const handleDuplicate = async () => {
    const res = await fetch(`/api/campaigns/${id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'duplicate' }),
    });
    const json = await res.json();
    if (!json.ok) return toast.error(json.error);
    toast.success('Campaign duplicated as draft');
    router.push('/campaigns');
  };

  const handleExportCsv = () => {
    const rows = (data?.recipients ?? []).map((r) => ({
      Name: r.contacts?.display_name ?? '',
      Phone: r.phone_e164,
      Status: r.status,
      WAMID: r.wamid ?? '',
      ErrorCode: r.error_code ?? '',
      ErrorMessage: r.error_message ?? '',
      SentAt: r.sent_at ?? '',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'CampaignReport');
    XLSX.writeFile(wb, `campaign_${id.slice(0, 8)}_report.csv`);
  };

  if (isLoading) return <div className="p-6 text-xs text-[var(--muted-foreground)]">Loading report...</div>;
  if (!data?.campaign) return <div className="p-6 text-xs text-red-500">Campaign not found.</div>;

  const recipients = data.recipients;
  const counts = {
    accepted: recipients.filter((r) => ['accepted', 'sent', 'delivered', 'read'].includes(r.status)).length,
    delivered: recipients.filter((r) => ['delivered', 'read'].includes(r.status)).length,
    read: recipients.filter((r) => r.status === 'read').length,
    failed: recipients.filter((r) => r.status === 'failed').length,
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Link href="/campaigns">
            <Button variant="ghost" size="sm"><ArrowLeft className="h-4 w-4" /></Button>
          </Link>
          <div>
            <h1 className="text-lg font-semibold">{data.campaign.name}</h1>
            <p className="text-xs text-[var(--muted-foreground)]">
              Template: {data.campaign.templates?.name} • Est. Cost: {formatCurrencyINR(Number(data.campaign.estimated_cost_inr ?? 0))}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleDuplicate}>
            <Copy className="h-3.5 w-3.5" /> Duplicate
          </Button>
          {counts.failed > 0 && (
            <Button variant="outline" size="sm" onClick={handleRetryFailed}>
              <RotateCcw className="h-3.5 w-3.5" /> Retry Transient Failures
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={handleExportCsv}>
            <Download className="h-3.5 w-3.5" /> Export CSV
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <Card className="p-3"><div className="text-xs text-[var(--muted-foreground)]">Accepted/Sent</div><div className="text-xl font-semibold">{counts.accepted}</div></Card>
        <Card className="p-3"><div className="text-xs text-[var(--muted-foreground)]">Delivered</div><div className="text-xl font-semibold text-green-600">{counts.delivered}</div></Card>
        <Card className="p-3"><div className="text-xs text-[var(--muted-foreground)]">Read</div><div className="text-xl font-semibold text-blue-600">{counts.read}</div></Card>
        <Card className="p-3"><div className="text-xs text-[var(--muted-foreground)]">Failed</div><div className="text-xl font-semibold text-red-600">{counts.failed}</div></Card>
      </div>

      <Card className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--muted-foreground)]">
            <tr>
              <th className="px-4 py-2">Recipient</th>
              <th className="px-4 py-2">Phone</th>
              <th className="px-4 py-2">Status</th>
              <th className="px-4 py-2">Error</th>
              <th className="px-4 py-2">Sent At</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {recipients.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-2 font-medium">{r.contacts?.display_name ?? '—'}</td>
                <td className="px-4 py-2 font-mono">{r.phone_e164}</td>
                <td className="px-4 py-2">
                  <Badge variant={r.status === 'failed' ? 'danger' : r.status === 'read' || r.status === 'delivered' ? 'success' : 'outline'}>
                    {r.status}
                  </Badge>
                </td>
                <td className="px-4 py-2 text-red-500">{r.error_message ?? '—'}</td>
                <td className="px-4 py-2 text-[var(--muted-foreground)]">{formatDateTimeIST(r.sent_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
