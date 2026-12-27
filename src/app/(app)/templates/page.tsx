'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { RefreshCw, Plus, Trash2, Pencil } from 'lucide-react';
import { Badge, Button, Card, EmptyState, Input, Select, Textarea } from '@/components/ui/primitives';

interface TemplateRow {
  id: string;
  meta_template_id: string | null;
  name: string;
  language: string;
  category: 'MARKETING' | 'UTILITY' | 'AUTHENTICATION';
  status: string;
  quality_score: string | null;
  rejection_reason: string | null;
  components: Array<{
    type: string;
    text?: string;
    format?: string;
    buttons?: Array<{ type: string; text: string; url?: string; phone_number?: string }>;
  }>;
}

export default function TemplatesPage() {
  const queryClient = useQueryClient();
  const [syncing, setSyncing] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<TemplateRow | null>(null);
  const [form, setForm] = useState({
    name: '',
    language: 'en',
    category: 'MARKETING' as 'MARKETING' | 'UTILITY' | 'AUTHENTICATION',
    headerText: '',
    bodyText: 'Hello {{1}}, thank you for contacting Apple Interiors Hyderabad!',
    footerText: 'Apple Interiors — We build your Dream',
    sampleVar1: 'Customer',
  });

  const openEditModal = (tpl: TemplateRow) => {
    const header = tpl.components?.find((c) => c.type === 'HEADER')?.text ?? '';
    const body = tpl.components?.find((c) => c.type === 'BODY')?.text ?? '';
    const footer = tpl.components?.find((c) => c.type === 'FOOTER')?.text ?? '';
    setEditingTemplate(tpl);
    setForm({
      name: tpl.name,
      language: tpl.language,
      category: tpl.category,
      headerText: header,
      bodyText: body,
      footerText: footer,
      sampleVar1: 'Customer',
    });
    setShowCreate(true);
  };

  const { data: templates = [], isLoading } = useQuery<TemplateRow[]>({
    queryKey: ['templates'],
    queryFn: async () => {
      const res = await fetch('/api/whatsapp/templates');
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      return json.data;
    },
  });

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await fetch('/api/whatsapp/templates/sync', { method: 'POST' });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      toast.success(json.data.demo ? json.data.message : `Synced ${json.data.synced} templates from Meta`);
      queryClient.invalidateQueries({ queryKey: ['templates'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const components: Record<string, unknown>[] = [];
    if (form.headerText.trim()) {
      components.push({ type: 'HEADER', format: 'TEXT', text: form.headerText.trim() });
    }
    components.push({
      type: 'BODY',
      text: form.bodyText,
      ...(form.bodyText.includes('{{1}}') ? { example: { body_text: [[form.sampleVar1 || 'Customer']] } } : {}),
    });
    if (form.footerText.trim()) {
      components.push({ type: 'FOOTER', text: form.footerText.trim() });
    }

    const res = await fetch('/api/whatsapp/templates', {
      method: editingTemplate ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        editingTemplate
          ? {
              id: editingTemplate.id,
              meta_template_id: editingTemplate.meta_template_id,
              category: form.category,
              components,
            }
          : {
              name: form.name.trim(),
              language: form.language,
              category: form.category,
              components,
            }
      ),
    });
    const json = await res.json();
    if (!json.ok) return toast.error(json.error);
    toast.success(editingTemplate ? 'Template updated on Meta' : 'Template submitted to Meta');
    setShowCreate(false);
    setEditingTemplate(null);
    queryClient.invalidateQueries({ queryKey: ['templates'] });
  };

  const handleDelete = async (tpl: TemplateRow) => {
    if (!confirm(`Delete template "${tpl.name}"?`)) return;
    const res = await fetch(`/api/whatsapp/templates?id=${tpl.id}&name=${encodeURIComponent(tpl.name)}`, {
      method: 'DELETE',
    });
    const json = await res.json();
    if (!json.ok) return toast.error(json.error);
    toast.success('Template deleted');
    queryClient.invalidateQueries({ queryKey: ['templates'] });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Message Templates</h1>
          <p className="text-xs text-[var(--muted-foreground)]">
            Synchronized with Meta WABA 1260734152705882
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleSync} disabled={syncing}>
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} /> Sync Meta Templates
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setEditingTemplate(null);
              setShowCreate(true);
            }}
          >
            <Plus className="h-4 w-4" /> Create Template
          </Button>
        </div>
      </div>

      {isLoading ? (
        <Card className="p-8 text-center text-xs text-[var(--muted-foreground)]">Loading templates...</Card>
      ) : templates.length === 0 ? (
        <EmptyState
          title="No templates found"
          description="Synchronize existing templates from Meta or create a new template."
          action={<Button size="sm" onClick={handleSync}>Sync Now</Button>}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {templates.map((tpl) => {
            const header = tpl.components?.find((c) => c.type === 'HEADER');
            const body = tpl.components?.find((c) => c.type === 'BODY')?.text ?? '';
            const footer = tpl.components?.find((c) => c.type === 'FOOTER')?.text;
            const buttons = tpl.components?.find((c) => c.type === 'BUTTONS')?.buttons ?? [];
            return (
              <Card key={tpl.id} className="flex flex-col justify-between p-4 space-y-3">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold font-mono">{tpl.name}</h3>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <Badge variant={tpl.status === 'APPROVED' ? 'success' : tpl.status === 'REJECTED' ? 'danger' : 'warning'}>
                          {tpl.status}
                        </Badge>
                        <Badge variant="outline">{tpl.category}</Badge>
                        <Badge variant="outline">{tpl.language}</Badge>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button variant="ghost" size="sm" onClick={() => openEditModal(tpl)} title="Edit template">
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => handleDelete(tpl)} title="Delete template">
                        <Trash2 className="h-3.5 w-3.5 text-red-500" />
                      </Button>
                    </div>
                  </div>
                  <div className="mt-3 rounded bg-[var(--surface-muted)] p-2.5 text-xs space-y-1.5">
                    {header?.text && <div className="font-semibold">{header.text}</div>}
                    <div className="whitespace-pre-wrap">{body}</div>
                    {footer && <div className="text-[11px] text-[var(--muted-foreground)]">{footer}</div>}
                    {buttons.length > 0 && (
                      <div className="pt-1.5 border-t border-[var(--border)] flex flex-wrap gap-1.5">
                        {buttons.map((b, i) => (
                          <span key={i} className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-medium text-green-700 dark:text-green-400">
                            {b.text}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  {tpl.rejection_reason && (
                    <p className="mt-2 text-xs text-red-500">Rejection reason: {tpl.rejection_reason}</p>
                  )}
                </div>
                <div className="text-[11px] text-[var(--muted-foreground)]">
                  Quality: {tpl.quality_score ?? 'N/A'}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-lg p-5">
            <h3 className="text-sm font-semibold mb-3">
              {editingTemplate ? `Edit Template: ${editingTemplate.name}` : 'Create Meta Message Template'}
            </h3>
            <form onSubmit={handleSaveTemplate} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <Input
                  required
                  disabled={Boolean(editingTemplate)}
                  placeholder="template_name (lowercase_underscores)"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
                <Select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value as 'MARKETING' | 'UTILITY' | 'AUTHENTICATION' })}
                >
                  <option value="MARKETING">MARKETING</option>
                  <option value="UTILITY">UTILITY</option>
                  <option value="AUTHENTICATION">AUTHENTICATION</option>
                </Select>
              </div>
              <Input
                placeholder="Optional Header Text"
                value={form.headerText}
                onChange={(e) => setForm({ ...form, headerText: e.target.value })}
              />
              <Textarea
                required
                placeholder="Body text (use {{1}} for variables)"
                value={form.bodyText}
                onChange={(e) => setForm({ ...form, bodyText: e.target.value })}
              />
              <Input
                placeholder="Sample value for {{1}}"
                value={form.sampleVar1}
                onChange={(e) => setForm({ ...form, sampleVar1: e.target.value })}
              />
              <Input
                placeholder="Optional Footer Text"
                value={form.footerText}
                onChange={(e) => setForm({ ...form, footerText: e.target.value })}
              />
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setShowCreate(false);
                    setEditingTemplate(null);
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit">{editingTemplate ? 'Save & Submit Edit to Meta' : 'Submit to Meta'}</Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
