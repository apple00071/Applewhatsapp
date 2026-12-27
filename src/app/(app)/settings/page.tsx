'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Save } from 'lucide-react';
import { formatDateTimeIST } from '@/lib/utils';
import { Badge, Button, Card, Input, Textarea } from '@/components/ui/primitives';

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'whatsapp' | 'business' | 'security' | 'webhooks'>('whatsapp');
  const [businessDraft, setBusinessDraft] = useState<Partial<{
    name: string;
    timezone: string;
    away_message: string;
    office_start: string;
    office_end: string;
  }>>({});

  const { data } = useQuery({
    queryKey: ['settings-all'],
    queryFn: async () => {
      const res = await fetch('/api/settings');
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      return json.data;
    },
  });

  const biz = data?.settings?.business ?? {};
  const businessForm = {
    name: businessDraft.name ?? String(biz.name ?? 'Apple Interiors Hyderabad'),
    timezone: businessDraft.timezone ?? String(biz.timezone ?? 'Asia/Kolkata'),
    away_message: businessDraft.away_message ?? String(biz.away_message ?? ''),
    office_start: businessDraft.office_start ?? String(biz.office_hours?.start ?? '09:30'),
    office_end: businessDraft.office_end ?? String(biz.office_hours?.end ?? '19:00'),
  };

  const handleSaveBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        key: 'business',
        value: {
          ...biz,
          name: businessForm.name,
          timezone: businessForm.timezone,
          away_message: businessForm.away_message,
          office_hours: {
            ...(biz.office_hours ?? { days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] }),
            start: businessForm.office_start,
            end: businessForm.office_end,
          },
        },
      }),
    });
    const json = await res.json();
    if (!json.ok) return toast.error(json.error);
    toast.success('Business settings saved');
    setBusinessDraft({});
    queryClient.invalidateQueries({ queryKey: ['settings-all'] });
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold">Settings</h1>
        <p className="text-xs text-[var(--muted-foreground)]">
          WhatsApp Cloud API configuration, business hours, credential status, audit logs, and webhook monitor
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-[var(--border)] pb-2">
        <Button size="sm" variant={tab === 'whatsapp' ? 'primary' : 'ghost'} onClick={() => setTab('whatsapp')}>
          WhatsApp Connection
        </Button>
        <Button size="sm" variant={tab === 'business' ? 'primary' : 'ghost'} onClick={() => setTab('business')}>
          Business Settings
        </Button>
        <Button size="sm" variant={tab === 'security' ? 'primary' : 'ghost'} onClick={() => setTab('security')}>
          Security & Audit Logs
        </Button>
        <Button size="sm" variant={tab === 'webhooks' ? 'primary' : 'ghost'} onClick={() => setTab('webhooks')}>
          Webhook Monitor
        </Button>
      </div>

      {tab === 'whatsapp' && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="p-4 space-y-2 text-xs">
            <h2 className="text-sm font-semibold">Meta Cloud API Configuration</h2>
            <div><strong>Business:</strong> Apple Interiors Hyderabad</div>
            <div><strong>WhatsApp Number:</strong> +91 96039 60337</div>
            <div><strong>Phone Number ID:</strong> <span className="font-mono">{data?.whatsappConfig?.phoneNumberId}</span></div>
            <div><strong>Messaging Account ID:</strong> <span className="font-mono">{data?.whatsappConfig?.businessAccountId}</span></div>
            <div><strong>Meta App ID:</strong> <span className="font-mono">{data?.whatsappConfig?.appId}</span></div>
            <div><strong>Graph API Version:</strong> {data?.whatsappConfig?.apiVersion}</div>
          </Card>

          <Card className="p-4 space-y-2 text-xs">
            <h2 className="text-sm font-semibold">Webhook & Coexistence Strategy</h2>
            <div><strong>New Callback URL:</strong> <span className="font-mono">{data?.whatsappConfig?.proposedWebhookUrl}</span></div>
            <div><strong>Existing Webhook:</strong> <span className="font-mono">{data?.whatsappConfig?.legacyWebhookUrl}</span></div>
            <p className="text-[var(--muted-foreground)] pt-1">
              Existing webhook is preserved. Forward or migrate events only after verifying no other integration depends on it.
              Coexistence fields (<span className="font-mono">smb_message_echoes</span>, <span className="font-mono">smb_app_state_sync</span>, <span className="font-mono">history</span>) are handled when enabled by Meta.
            </p>
          </Card>
        </div>
      )}

      {tab === 'business' && (
        <Card className="max-w-xl p-5">
          <h2 className="text-sm font-semibold mb-3">Business Profile & Office Hours</h2>
          <form onSubmit={handleSaveBusiness} className="space-y-3 text-xs">
            <div>
              <label className="mb-1 block font-medium">Business Name</label>
              <Input
                value={businessForm.name}
                onChange={(e) => setBusinessDraft({ ...businessDraft, name: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block font-medium">Timezone</label>
                <Input
                  value={businessForm.timezone}
                  onChange={(e) => setBusinessDraft({ ...businessDraft, timezone: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Open Time</label>
                <Input
                  type="time"
                  value={businessForm.office_start}
                  onChange={(e) => setBusinessDraft({ ...businessDraft, office_start: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Close Time</label>
                <Input
                  type="time"
                  value={businessForm.office_end}
                  onChange={(e) => setBusinessDraft({ ...businessDraft, office_end: e.target.value })}
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block font-medium">After-Hours Away Message</label>
              <Textarea
                value={businessForm.away_message}
                onChange={(e) => setBusinessDraft({ ...businessDraft, away_message: e.target.value })}
              />
            </div>
            <div className="flex justify-end">
              <Button type="submit" size="sm">
                <Save className="h-3.5 w-3.5" /> Save Business Settings
              </Button>
            </div>
          </form>
        </Card>
      )}

      {tab === 'security' && (
        <div className="space-y-4">
          <Card className="p-4 space-y-2 text-xs">
            <h2 className="text-sm font-semibold">Server-Side Credential Status (Redacted)</h2>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries((data?.credentials ?? {}) as Record<string, { configured: boolean; preview: string }>).map(
                ([k, v]) => (
                  <div key={k} className="rounded border border-[var(--border)] p-2.5">
                    <div className="font-mono text-[11px]">{k}</div>
                    <div className="mt-1 flex items-center justify-between">
                      <Badge variant={v.configured ? 'success' : 'warning'}>
                        {v.configured ? 'Configured' : 'Missing'}
                      </Badge>
                      <span className="font-mono text-[11px] text-[var(--muted-foreground)]">{v.preview}</span>
                    </div>
                  </div>
                )
              )}
            </div>
          </Card>

          <Card className="overflow-x-auto">
            <div className="border-b border-[var(--border)] px-4 py-2 text-xs font-semibold">Recent Audit Logs</div>
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--surface-muted)] text-[var(--muted-foreground)]">
                <tr>
                  <th className="px-4 py-2">Action</th>
                  <th className="px-4 py-2">Resource</th>
                  <th className="px-4 py-2">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {(data?.auditLogs ?? []).map((a: { id: string; action: string; resource_type: string; created_at: string }) => (
                  <tr key={a.id}>
                    <td className="px-4 py-2 font-mono">{a.action}</td>
                    <td className="px-4 py-2">{a.resource_type}</td>
                    <td className="px-4 py-2 text-[var(--muted-foreground)]">{formatDateTimeIST(a.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      {tab === 'webhooks' && (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--muted-foreground)]">
              <tr>
                <th className="px-4 py-2">Source</th>
                <th className="px-4 py-2">Event Type</th>
                <th className="px-4 py-2">Status</th>
                <th className="px-4 py-2">Received</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {(data?.webhooks ?? []).map((w: { id: string; source: string; event_type: string; status: string; received_at: string }) => (
                <tr key={w.id}>
                  <td className="px-4 py-2 font-mono">{w.source}</td>
                  <td className="px-4 py-2">{w.event_type}</td>
                  <td className="px-4 py-2">
                    <Badge variant={w.status === 'processed' ? 'success' : 'warning'}>{w.status}</Badge>
                  </td>
                  <td className="px-4 py-2 text-[var(--muted-foreground)]">{formatDateTimeIST(w.received_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
