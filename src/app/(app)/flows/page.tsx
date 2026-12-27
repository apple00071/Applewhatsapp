'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { RefreshCw, Plus, GitBranch } from 'lucide-react';
import { Badge, Button, Card, EmptyState, Input } from '@/components/ui/primitives';

export default function WhatsAppFlowsPage() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  const { data: flows = [] } = useQuery<Array<{ id: string; meta_flow_id: string | null; name: string; status: string; categories: string[] }>>({
    queryKey: ['whatsapp-flows'],
    queryFn: async () => {
      const res = await fetch('/api/whatsapp/flows');
      const json = await res.json();
      return json.ok ? json.data : [];
    },
  });

  const handleSync = async () => {
    const res = await fetch('/api/whatsapp/flows', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'sync' }),
    });
    const json = await res.json();
    if (!json.ok) return toast.error(json.error);
    toast.success(json.data.note ?? `Synced ${json.data.synced} flows`);
    queryClient.invalidateQueries({ queryKey: ['whatsapp-flows'] });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/whatsapp/flows', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'create', name, categories: ['LEAD_GENERATION'] }),
    });
    const json = await res.json();
    if (!json.ok) return toast.error(json.error);
    toast.success('Flow draft created');
    setShowCreate(false);
    setName('');
    queryClient.invalidateQueries({ queryKey: ['whatsapp-flows'] });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">WhatsApp Flows</h1>
          <p className="text-xs text-[var(--muted-foreground)]">
            Structured consultation booking & interior requirement forms (requires Meta Flows API eligibility)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleSync}>
            <RefreshCw className="h-4 w-4" /> Sync Flows
          </Button>
          <Button size="sm" onClick={() => setShowCreate(true)}>
            <Plus className="h-4 w-4" /> New Flow
          </Button>
        </div>
      </div>

      {flows.length === 0 ? (
        <EmptyState
          icon={<GitBranch className="h-8 w-8" />}
          title="No WhatsApp Flows found"
          description="Synchronize existing Flows from Meta or create a consultation booking Flow."
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-3">
          {flows.map((f) => (
            <Card key={f.id} className="p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">{f.name}</span>
                <Badge variant={f.status === 'PUBLISHED' ? 'success' : 'outline'}>{f.status}</Badge>
              </div>
              <div className="text-xs text-[var(--muted-foreground)] font-mono">
                Meta ID: {f.meta_flow_id ?? 'Local Draft'}
              </div>
            </Card>
          ))}
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-sm p-5">
            <h3 className="text-sm font-semibold mb-3">Create WhatsApp Flow</h3>
            <form onSubmit={handleCreate} className="space-y-3">
              <Input required placeholder="e.g., Consultation Booking" value={name} onChange={(e) => setName(e.target.value)} />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
                <Button type="submit">Create</Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
