'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { RefreshCw, CheckCircle2, AlertTriangle } from 'lucide-react';
import { formatDateTimeIST } from '@/lib/utils';
import { Badge, Button, Card } from '@/components/ui/primitives';

export default function CrmIntegrationPage() {
  const queryClient = useQueryClient();
  const [testing, setTesting] = useState(false);

  const { data } = useQuery({
    queryKey: ['crm-integration'],
    queryFn: async () => {
      const res = await fetch('/api/crm/sync');
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      return json.data as {
        configured: boolean;
        baseUrl: string;
        config: { is_enabled: boolean; last_tested_at: string | null; last_test_status: string | null } | null;
        events: Array<{
          id: string;
          direction: string;
          entity_type: string;
          status: string;
          error_message: string | null;
          created_at: string;
        }>;
      };
    },
  });

  const handleTest = async () => {
    setTesting(true);
    try {
      const res = await fetch('/api/crm/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'test' }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      toast.success('CRM connection verified');
      queryClient.invalidateQueries({ queryKey: ['crm-integration'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'CRM test failed');
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Apple Interiors Manager CRM</h1>
          <p className="text-xs text-[var(--muted-foreground)]">
            Bidirectional sync with {data?.baseUrl ?? 'https://app.appleinteriors.in'}
          </p>
        </div>
        <Button size="sm" onClick={handleTest} disabled={testing}>
          <RefreshCw className={`h-4 w-4 ${testing ? 'animate-spin' : ''}`} /> Test CRM Connection
        </Button>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <Card className="p-4">
          <div className="text-xs text-[var(--muted-foreground)]">API Credentials</div>
          <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold">
            {data?.configured ? (
              <>
                <CheckCircle2 className="h-4 w-4 text-green-600" /> Configured
              </>
            ) : (
              <>
                <AlertTriangle className="h-4 w-4 text-amber-500" /> Missing CRM_API_KEY
              </>
            )}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-[var(--muted-foreground)]">Last Test Status</div>
          <div className="mt-1 text-sm font-semibold">{data?.config?.last_test_status ?? 'Not tested yet'}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-[var(--muted-foreground)]">Inbound Webhook Endpoint</div>
          <div className="mt-1 truncate font-mono text-xs">/api/crm/webhook</div>
        </Card>
      </div>

      <Card className="overflow-x-auto">
        <div className="border-b border-[var(--border)] px-4 py-2.5 text-xs font-semibold">
          Recent Synchronization Logs
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--muted-foreground)]">
            <tr>
              <th className="px-4 py-2">Direction</th>
              <th className="px-4 py-2">Event</th>
              <th className="px-4 py-2">Status</th>
              <th className="px-4 py-2">Error</th>
              <th className="px-4 py-2">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {(data?.events ?? []).length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-[var(--muted-foreground)]">
                  No synchronization events recorded yet.
                </td>
              </tr>
            ) : (
              data?.events.map((ev) => (
                <tr key={ev.id}>
                  <td className="px-4 py-2 uppercase">{ev.direction}</td>
                  <td className="px-4 py-2 font-mono">{ev.entity_type}</td>
                  <td className="px-4 py-2">
                    <Badge variant={ev.status === 'success' ? 'success' : 'danger'}>{ev.status}</Badge>
                  </td>
                  <td className="px-4 py-2 text-red-500">{ev.error_message ?? '—'}</td>
                  <td className="px-4 py-2 text-[var(--muted-foreground)]">{formatDateTimeIST(ev.created_at)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
