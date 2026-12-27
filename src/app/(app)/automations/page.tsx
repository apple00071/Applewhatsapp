'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, Workflow, Power, Edit } from 'lucide-react';
import { Badge, Button, Card, EmptyState, Input } from '@/components/ui/primitives';

interface AutomationRow {
  id: string;
  name: string;
  description: string | null;
  trigger_type: string;
  is_active: boolean;
  is_draft_template: boolean;
  active_version: number;
}

export default function AutomationsPage() {
  const queryClient = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');

  const { data: automations = [], isLoading } = useQuery<AutomationRow[]>({
    queryKey: ['automations'],
    queryFn: async () => {
      const res = await fetch('/api/automations');
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      return json.data;
    },
  });

  const toggleActive = async (auto: AutomationRow) => {
    const res = await fetch('/api/automations', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: auto.id, is_active: !auto.is_active }),
    });
    const json = await res.json();
    if (!json.ok) return toast.error(json.error);
    toast.success(auto.is_active ? 'Automation paused' : 'Automation activated');
    queryClient.invalidateQueries({ queryKey: ['automations'] });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/automations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    const json = await res.json();
    if (!json.ok) return toast.error(json.error);
    toast.success('Workflow created');
    setShowCreate(false);
    setName('');
    queryClient.invalidateQueries({ queryKey: ['automations'] });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">Visual Automations</h1>
          <p className="text-xs text-[var(--muted-foreground)]">
            React Flow workflows backed by durable Trigger.dev jobs
          </p>
        </div>
        <Button size="sm" onClick={() => setShowCreate(true)}>
          <Plus className="h-4 w-4" /> New Workflow
        </Button>
      </div>

      {isLoading ? (
        <Card className="p-8 text-center text-xs text-[var(--muted-foreground)]">Loading workflows...</Card>
      ) : automations.length === 0 ? (
        <EmptyState
          icon={<Workflow className="h-8 w-8" />}
          title="No automations yet"
          description="Create your first visual WhatsApp automation workflow."
          action={<Button size="sm" onClick={() => setShowCreate(true)}>Create Workflow</Button>}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {automations.map((auto) => (
            <Card key={auto.id} className="flex flex-col justify-between p-4 space-y-3">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold">{auto.name}</h3>
                  <Badge variant={auto.is_active ? 'success' : 'outline'}>
                    {auto.is_active ? 'Active' : 'Draft'}
                  </Badge>
                </div>
                <p className="mt-1.5 text-xs text-[var(--muted-foreground)]">{auto.description ?? 'Custom workflow'}</p>
                <div className="mt-2 text-[11px] font-mono text-[var(--muted-foreground)]">
                  Trigger: {auto.trigger_type} • v{auto.active_version}
                </div>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-[var(--border)]">
                <Button size="sm" variant="outline" onClick={() => toggleActive(auto)}>
                  <Power className="h-3.5 w-3.5" /> {auto.is_active ? 'Disable' : 'Enable'}
                </Button>
                <Link href={`/automations/${auto.id}`}>
                  <Button size="sm">
                    <Edit className="h-3.5 w-3.5" /> Open Builder
                  </Button>
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-sm p-5">
            <h3 className="text-sm font-semibold mb-3">Create Automation Workflow</h3>
            <form onSubmit={handleCreate} className="space-y-3">
              <Input
                required
                placeholder="Workflow name (e.g., Modular Kitchen Enquiry)"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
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
