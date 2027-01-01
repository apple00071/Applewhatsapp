'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button, Card, Input, Select, Textarea } from '@/components/ui/primitives';

export default function NewCampaignPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('festival');
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);
  const [tagFilter, setTagFilter] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [variableMapping, setVariableMapping] = useState<Record<string, string>>({ '1': 'first_name' });
  const [scheduledAt, setScheduledAt] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { data: tags = [] } = useQuery<Array<{ id: string; name: string }>>({
    queryKey: ['tags-campaign'],
    queryFn: async () => {
      const res = await fetch('/api/tags');
      const json = await res.json();
      return json.ok ? json.data : [];
    },
  });

  const { data: contactsData } = useQuery<{
    items: Array<{ id: string; display_name: string; phone_e164: string; marketing_consent: boolean; opt_out: boolean }>;
  }>({
    queryKey: ['contacts-campaign', tagFilter],
    queryFn: async () => {
      const params = new URLSearchParams({ pageSize: '500' });
      if (tagFilter) params.set('tagId', tagFilter);
      const res = await fetch(`/api/contacts?${params.toString()}`);
      const json = await res.json();
      return json.ok ? json.data : { items: [] };
    },
  });

  const { data: templates = [] } = useQuery<
    Array<{ id: string; name: string; status: string; category: string; components?: Array<{ type: string; text?: string }> }>
  >({
    queryKey: ['templates-approved'],
    queryFn: async () => {
      const res = await fetch('/api/whatsapp/templates');
      const json = await res.json();
      return json.ok ? json.data.filter((t: { status: string }) => t.status === 'APPROVED') : [];
    },
  });

  const activeTemplate = templates.find((t) => t.id === templateId);
  const templateBody = activeTemplate?.components?.find((c) => c.type === 'BODY')?.text ?? '';
  const templateVars = Array.from(new Set(Array.from(templateBody.matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/g)).map((m) => m[1])));

  const contacts = contactsData?.items ?? [];
  const eligibleSelected = contacts.filter(
    (c) => selectedContactIds.includes(c.id) && c.marketing_consent && !c.opt_out
  );

  const toggleContact = (id: string) => {
    setSelectedContactIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectAllOptedIn = () => {
    setSelectedContactIds(contacts.filter((c) => c.marketing_consent && !c.opt_out).map((c) => c.id));
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      const res = await fetch('/api/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          description,
          category,
          templateId,
          recipientIds: selectedContactIds,
          variableMapping,
          scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : null,
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      toast.success('Campaign created');
      router.push('/campaigns');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create campaign');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <h1 className="text-lg font-semibold">Create Campaign (Step {step} of 5)</h1>
        <p className="text-xs text-[var(--muted-foreground)]">
          Only opted-in contacts without opt-out suppression will receive marketing messages.
        </p>
      </div>

      <Card className="p-5 space-y-4">
        {step === 1 && (
          <div className="space-y-3 text-xs">
            <h2 className="text-sm font-semibold">Step 1 — Campaign Details</h2>
            <Input required placeholder="Campaign Name (e.g., Ugadi 2026 Wishes)" value={name} onChange={(e) => setName(e.target.value)} />
            <Textarea placeholder="Description" value={description} onChange={(e) => setDescription(e.target.value)} />
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="festival">Festival Wishes (Ugadi / Sankranti / Diwali)</option>
              <option value="promotional">Promotional Offer</option>
              <option value="announcement">New Project Announcement</option>
              <option value="consultation">Consultation Invitation</option>
            </Select>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Step 2 — Select Recipients ({selectedContactIds.length} selected)</h2>
              <div className="flex items-center gap-2">
                <Select value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} className="w-44 h-8">
                  <option value="">All Lists / Tags</option>
                  {tags.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </Select>
                <Button size="sm" variant="outline" onClick={selectAllOptedIn}>Select All Opted-In</Button>
              </div>
            </div>
            <div className="max-h-64 overflow-y-auto divide-y divide-[var(--border)] border border-[var(--border)] rounded">
              {contacts.length === 0 ? (
                <div className="p-6 text-center text-xs text-[var(--muted-foreground)] space-y-2">
                  <p>No contacts in your directory yet.</p>
                  <Link href="/contacts" className="inline-block font-medium text-[#CA8A04] hover:underline">
                    Go to Contacts to add or import customers →
                  </Link>
                </div>
              ) : (
                contacts.map((c) => (
                  <label key={c.id} className="flex items-center justify-between px-3 py-2 hover:bg-[var(--surface-muted)]">
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={selectedContactIds.includes(c.id)}
                        onChange={() => toggleContact(c.id)}
                      />
                      <span>{c.display_name} ({c.phone_e164})</span>
                    </span>
                    <span className="text-[11px] text-[var(--muted-foreground)]">
                      {c.opt_out ? 'Opted Out' : c.marketing_consent ? 'Eligible' : 'No Consent'}
                    </span>
                  </label>
                ))
              )}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3 text-xs">
            <h2 className="text-sm font-semibold">Step 3 — Select Approved Template & Map Variables</h2>
            <Select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
              <option value="">Choose an approved template...</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>{t.name} ({t.category})</option>
              ))}
            </Select>
            {templateBody && (
              <div className="rounded border border-[var(--border)] bg-[var(--surface-muted)] p-3 space-y-2">
                <div className="font-medium text-[11px] text-[var(--muted-foreground)]">Message Preview</div>
                <div className="whitespace-pre-wrap">
                  {templateVars.reduce(
                    (acc, v) =>
                      acc.replaceAll(
                        `{{${v}}}`,
                        `[${variableMapping[v] ?? 'first_name'}]`
                      ),
                    templateBody
                  )}
                </div>
              </div>
            )}
            {templateVars.length > 0 && (
              <div className="space-y-2">
                <div className="font-medium">Variable Mapping</div>
                {templateVars.map((v) => (
                  <div key={v} className="grid grid-cols-3 gap-2 items-center">
                    <span className="font-mono">{`{{${v}}}`}</span>
                    <Select
                      className="col-span-2"
                      value={variableMapping[v] ?? 'first_name'}
                      onChange={(e) => setVariableMapping({ ...variableMapping, [v]: e.target.value })}
                    >
                      <option value="first_name">Contact First Name</option>
                      <option value="display_name">Contact Full Name</option>
                      <option value="location">Property Location</option>
                      <option value="bhk_config">BHK Configuration</option>
                    </Select>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {step === 4 && (
          <div className="space-y-3 text-xs">
            <h2 className="text-sm font-semibold">Step 4 — Schedule (Asia/Kolkata)</h2>
            <p className="text-[var(--muted-foreground)]">Leave empty to save as Draft and start manually.</p>
            <Input type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} />
          </div>
        )}

        {step === 5 && (
          <div className="space-y-2 text-xs">
            <h2 className="text-sm font-semibold">Step 5 — Review & Confirm</h2>
            <div><strong>Name:</strong> {name}</div>
            <div><strong>Total Selected:</strong> {selectedContactIds.length}</div>
            <div><strong>Eligible (Opted-In):</strong> {eligibleSelected.length}</div>
            <div><strong>Ineligible / Opted-Out Removed:</strong> {selectedContactIds.length - eligibleSelected.length}</div>
            <div><strong>Schedule:</strong> {scheduledAt ? scheduledAt : 'Save as Draft'} (Asia/Kolkata)</div>
          </div>
        )}

        <div className="flex justify-between pt-4 border-t border-[var(--border)]">
          <Button variant="outline" disabled={step === 1} onClick={() => setStep((s) => s - 1)}>
            Back
          </Button>
          {step < 5 ? (
            <Button
              onClick={() => setStep((s) => s + 1)}
              disabled={(step === 1 && !name.trim()) || (step === 2 && selectedContactIds.length === 0) || (step === 3 && !templateId)}
            >
              Next
            </Button>
          ) : (
            <Button variant="whatsapp" onClick={handleSubmit} disabled={submitting}>
              {submitting ? 'Creating...' : 'Create Campaign'}
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}
