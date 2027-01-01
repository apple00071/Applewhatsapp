'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as XLSX from 'xlsx';
import { toast } from 'sonner';
import { Plus, Upload, Download, Search, Trash2, Pencil, Tag } from 'lucide-react';
import { formatDateTimeIST } from '@/lib/utils';
import { Badge, Button, Card, EmptyState, Input, Select, Textarea } from '@/components/ui/primitives';

interface ContactRow {
  id: string;
  first_name: string | null;
  last_name: string | null;
  display_name: string;
  phone_e164: string;
  email: string | null;
  location: string | null;
  property_type: string | null;
  bhk_config: string | null;
  interior_requirements: string | null;
  budget_range: string | null;
  lead_source: string | null;
  lead_status: string | null;
  marketing_consent: boolean;
  opt_out: boolean;
  created_at: string;
}

interface TagRow {
  id: string;
  name: string;
  color: string;
}

export default function ContactsPage() {
  const queryClient = useQueryClient();
  const [q, setQ] = useState('');
  const [optOutFilter, setOptOutFilter] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [importTagName, setImportTagName] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectAllMatching, setSelectAllMatching] = useState(false);
  const [bulkTagId, setBulkTagId] = useState('');
  const [showTagsModal, setShowTagsModal] = useState(false);
  const [newTagName, setNewTagName] = useState('');
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingContact, setEditingContact] = useState<ContactRow | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [form, setForm] = useState({
    display_name: '',
    phone: '',
    email: '',
    location: '',
    property_type: '',
    bhk_config: '',
    interior_requirements: '',
    budget_range: '',
    lead_status: 'new',
    marketing_consent: false,
  });

  const [importRows, setImportRows] = useState<Record<string, string>[]>([]);
  const [importColumns, setImportColumns] = useState<string[]>([]);
  const [colMap, setColMap] = useState({ display_name: '', phone: '', email: '', location: '', bhk_config: '' });
  const [importResult, setImportResult] = useState<{ imported: number; duplicates: number; invalid: number } | null>(null);

  const { data, isLoading } = useQuery<{ items: ContactRow[]; total: number }>({
    queryKey: ['contacts', q, optOutFilter, tagFilter, page, pageSize],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (optOutFilter) params.set('optOut', optOutFilter);
      if (tagFilter) params.set('tagId', tagFilter);
      params.set('page', String(page));
      params.set('pageSize', String(pageSize));
      const res = await fetch(`/api/contacts?${params.toString()}`);
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      return json.data;
    },
  });

  const { data: tags = [] } = useQuery<TagRow[]>({
    queryKey: ['tags'],
    queryFn: async () => {
      const res = await fetch('/api/tags');
      const json = await res.json();
      return json.ok ? json.data : [];
    },
  });

  const openCreate = () => {
    setEditingContact(null);
    setForm({
      display_name: '',
      phone: '',
      email: '',
      location: '',
      property_type: '',
      bhk_config: '',
      interior_requirements: '',
      budget_range: '',
      lead_status: 'new',
      marketing_consent: false,
    });
    setShowFormModal(true);
  };

  const openEdit = (c: ContactRow) => {
    setEditingContact(c);
    setForm({
      display_name: c.display_name,
      phone: c.phone_e164,
      email: c.email ?? '',
      location: c.location ?? '',
      property_type: c.property_type ?? '',
      bhk_config: c.bhk_config ?? '',
      interior_requirements: c.interior_requirements ?? '',
      budget_range: c.budget_range ?? '',
      lead_status: c.lead_status ?? 'new',
      marketing_consent: c.marketing_consent,
    });
    setShowFormModal(true);
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/contacts', {
      method: editingContact ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editingContact ? { id: editingContact.id, ...form } : form),
    });
    const json = await res.json();
    if (!json.ok) return toast.error(json.error);
    toast.success(editingContact ? 'Contact updated' : 'Contact created');
    setShowFormModal(false);
    setEditingContact(null);
    queryClient.invalidateQueries({ queryKey: ['contacts'] });
  };

  const handleToggleConsent = async (c: ContactRow) => {
    const nextConsent = !c.marketing_consent;
    const res = await fetch('/api/contacts', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: c.id,
        marketing_consent: nextConsent,
        ...(nextConsent ? { opt_out: false } : {}),
      }),
    });
    const json = await res.json();
    if (!json.ok) return toast.error(json.error);
    toast.success(nextConsent ? 'Contact marked as Opted In' : 'Marketing consent removed');
    queryClient.invalidateQueries({ queryKey: ['contacts'] });
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this contact permanently?')) return;
    const res = await fetch(`/api/contacts?id=${id}`, { method: 'DELETE' });
    const json = await res.json();
    if (!json.ok) return toast.error(json.error);
    toast.success('Contact deleted');
    queryClient.invalidateQueries({ queryKey: ['contacts'] });
  };

  const handleBulkAssignTag = async () => {
    if (!bulkTagId || selectedIds.length === 0) return;
    const res = await fetch('/api/tags', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'bulk_assign', tagId: bulkTagId, contactIds: selectedIds }),
    });
    const json = await res.json();
    if (!json.ok) return toast.error(json.error);
    toast.success(`Tagged ${json.data.assigned} contacts`);
    setSelectedIds([]);
  };

  const handleCreateTag = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/tags', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newTagName }),
    });
    const json = await res.json();
    if (!json.ok) return toast.error(json.error);
    toast.success('Tag created');
    setNewTagName('');
    queryClient.invalidateQueries({ queryKey: ['tags'] });
  };

  const handleFileParse = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf);
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, string>>(sheet, { defval: '' });
    if (rows.length === 0) return toast.error('File has no rows');
    const cols = Object.keys(rows[0]);
    setImportRows(rows);
    setImportColumns(cols);
    setColMap({
      display_name: cols.find((c) => /name/i.test(c)) ?? cols[0] ?? '',
      phone: cols.find((c) => /phone|mobile|whatsapp/i.test(c)) ?? cols[1] ?? '',
      email: cols.find((c) => /email/i.test(c)) ?? '',
      location: cols.find((c) => /loc|city|area/i.test(c)) ?? '',
      bhk_config: cols.find((c) => /bhk/i.test(c)) ?? '',
    });
    setImportResult(null);
  };

  const handleImportSubmit = async () => {
    if (!colMap.phone) return toast.error('Map the Phone column first');
    const mapped = importRows.map((r) => ({
      display_name: colMap.display_name ? String(r[colMap.display_name] ?? '') : '',
      phone: String(r[colMap.phone] ?? ''),
      email: colMap.email ? String(r[colMap.email] ?? '') : '',
      location: colMap.location ? String(r[colMap.location] ?? '') : '',
      bhk_config: colMap.bhk_config ? String(r[colMap.bhk_config] ?? '') : '',
    }));

    const res = await fetch('/api/contacts/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rows: mapped, tagName: importTagName.trim() || undefined }),
    });
    const json = await res.json();
    if (!json.ok) return toast.error(json.error);
    setImportResult(json.data);
    toast.success(`Imported ${json.data.imported} contacts`);
    queryClient.invalidateQueries({ queryKey: ['contacts'] });
    queryClient.invalidateQueries({ queryKey: ['tags'] });
  };

  const handleExportCsv = () => {
    const items = data?.items ?? [];
    const ws = XLSX.utils.json_to_sheet(items);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Contacts');
    XLSX.writeFile(wb, 'apple_interiors_contacts.csv');
  };

  const items = data?.items ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Contacts ({data?.total ?? 0})</h1>
          <p className="text-xs text-[var(--muted-foreground)]">
            E.164 WhatsApp directory with explicit consent, tags & opt-out suppression
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setShowTagsModal(true)}>
            <Tag className="h-4 w-4" /> Tags ({tags.length})
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportCsv}>
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Button variant="outline" size="sm" onClick={() => setShowImport(true)}>
            <Upload className="h-4 w-4" /> Import CSV/Excel
          </Button>
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" /> Add Contact
          </Button>
        </div>
      </div>

      <Card className="p-3 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-[var(--muted-foreground)]" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name, phone, email, location..."
            className="pl-8"
          />
        </div>
        <Select value={optOutFilter} onChange={(e) => { setOptOutFilter(e.target.value); setPage(1); }} className="w-44">
          <option value="">All Statuses</option>
          <option value="false">Active (Not Opted Out)</option>
          <option value="true">Opted Out</option>
        </Select>
        <Select value={tagFilter} onChange={(e) => { setTagFilter(e.target.value); setPage(1); }} className="w-44">
          <option value="">All Lists / Tags</option>
          {tags.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </Select>
      </Card>

      {selectedIds.length > 0 && (
        <Card className="p-3 flex flex-wrap items-center justify-between gap-2 bg-[#EAB308]/10 border-[#EAB308]/40 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-medium">
              {selectAllMatching ? `All ${data?.total ?? 0} non-opted-out contacts selected` : `${selectedIds.length} contacts selected`}
            </span>
            {!selectAllMatching && (data?.total ?? 0) > selectedIds.length && (
              <button
                type="button"
                onClick={() => setSelectAllMatching(true)}
                className="font-semibold text-[#CA8A04] hover:underline"
              >
                Select all {data?.total} contacts
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="whatsapp"
              onClick={async () => {
                const res = await fetch('/api/contacts', {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(
                    selectAllMatching
                      ? { applyToAll: true, marketing_consent: true }
                      : { ids: selectedIds, marketing_consent: true }
                  ),
                });
                const json = await res.json();
                if (!json.ok) return toast.error(json.error);
                toast.success('Marked selected contacts as Opted In');
                setSelectedIds([]);
                setSelectAllMatching(false);
                queryClient.invalidateQueries({ queryKey: ['contacts'] });
              }}
            >
              Mark Selected Opted In
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                const res = await fetch('/api/contacts', {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(
                    selectAllMatching
                      ? { applyToAll: true, marketing_consent: false }
                      : { ids: selectedIds, marketing_consent: false }
                  ),
                });
                const json = await res.json();
                if (!json.ok) return toast.error(json.error);
                toast.success('Revoked marketing opt-in for selected contacts');
                setSelectedIds([]);
                setSelectAllMatching(false);
                queryClient.invalidateQueries({ queryKey: ['contacts'] });
              }}
            >
              Revoke Selected Opt-In
            </Button>
            <Select value={bulkTagId} onChange={(e) => setBulkTagId(e.target.value)} className="w-40 h-8">
              <option value="">Select tag...</option>
              {tags.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </Select>
            <Button size="sm" onClick={handleBulkAssignTag} disabled={!bulkTagId}>
              Assign Tag
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={async () => {
                if (selectAllMatching) {
                  toast.error('For safety, bulk delete applies to the currently selected page rows only.');
                  return;
                }
                if (!confirm(`Delete ${selectedIds.length} selected contact(s) permanently?`)) return;
                const res = await fetch('/api/contacts', {
                  method: 'DELETE',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ ids: selectedIds }),
                });
                const json = await res.json();
                if (!json.ok) return toast.error(json.error);
                toast.success(`Deleted ${selectedIds.length} contacts`);
                setSelectedIds([]);
                queryClient.invalidateQueries({ queryKey: ['contacts'] });
              }}
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete Selected
            </Button>
          </div>
        </Card>
      )}

      {(data?.total ?? 0) > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
          <div>
            Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, data?.total ?? 0)} of {data?.total ?? 0}
          </div>
          <div className="flex items-center gap-2">
            <Select
              value={String(pageSize)}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="w-28 h-8"
            >
              <option value="25">25 / page</option>
              <option value="50">50 / page</option>
              <option value="100">100 / page</option>
              <option value="250">250 / page</option>
            </Select>
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={page * pageSize >= (data?.total ?? 0)}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}

      {isLoading ? (
        <Card className="p-8 text-center text-xs text-[var(--muted-foreground)]">Loading contacts...</Card>
      ) : items.length === 0 ? (
        <EmptyState
          title="No contacts found"
          description="Add a customer manually or import a CSV/Excel contact list."
          action={<Button size="sm" onClick={openCreate}>Add Contact</Button>}
        />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--muted-foreground)]">
              <tr>
                <th className="px-3 py-2.5 w-8">
                  <input
                    type="checkbox"
                    checked={selectedIds.length === items.length && items.length > 0}
                    onChange={(e) => setSelectedIds(e.target.checked ? items.map((i) => i.id) : [])}
                  />
                </th>
                <th className="px-4 py-2.5 font-medium">Name</th>
                <th className="px-4 py-2.5 font-medium">WhatsApp (E.164)</th>
                <th className="px-4 py-2.5 font-medium">Location / BHK</th>
                <th className="px-4 py-2.5 font-medium">Consent</th>
                <th className="px-4 py-2.5 font-medium">Created</th>
                <th className="px-4 py-2.5 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {items.map((c) => (
                <tr key={c.id} className="hover:bg-[var(--surface-muted)]/50">
                  <td className="px-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(c.id)}
                      onChange={() =>
                        setSelectedIds((prev) =>
                          prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                        )
                      }
                    />
                  </td>
                  <td className="px-4 py-2.5 font-medium">{c.display_name}</td>
                  <td className="px-4 py-2.5 font-mono">{c.phone_e164}</td>
                  <td className="px-4 py-2.5 text-[var(--muted-foreground)]">
                    {[c.location, c.bhk_config].filter(Boolean).join(' • ') || '—'}
                  </td>
                  <td className="px-4 py-2.5">
                    {c.opt_out ? (
                      <Badge variant="danger">Opted Out</Badge>
                    ) : c.marketing_consent ? (
                      <Badge variant="success">Opted In</Badge>
                    ) : (
                      <Badge variant="outline">No Consent</Badge>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-[var(--muted-foreground)]">{formatDateTimeIST(c.created_at)}</td>
                  <td className="px-4 py-2.5 text-right space-x-1">
                    <Button variant="outline" size="sm" onClick={() => handleToggleConsent(c)}>
                      {c.marketing_consent ? 'Revoke Opt-In' : 'Mark Opted In'}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => openEdit(c)} title="Edit contact">
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => handleDelete(c.id)} title="Delete contact">
                      <Trash2 className="h-3.5 w-3.5 text-red-500" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {(data?.total ?? 0) > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
          <div>
            Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, data?.total ?? 0)} of {data?.total ?? 0}
          </div>
          <div className="flex items-center gap-2">
            <Select
              value={String(pageSize)}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="w-28 h-8"
            >
              <option value="25">25 / page</option>
              <option value="50">50 / page</option>
              <option value="100">100 / page</option>
              <option value="250">250 / page</option>
            </Select>
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={page * pageSize >= (data?.total ?? 0)}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      {showFormModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-md p-5">
            <h3 className="text-sm font-semibold mb-3">
              {editingContact ? `Edit Contact: ${editingContact.display_name}` : 'Add Customer Contact'}
            </h3>
            <form onSubmit={handleSaveContact} className="space-y-2.5 text-xs">
              <Input
                required
                placeholder="Full Name *"
                value={form.display_name}
                onChange={(e) => setForm({ ...form, display_name: e.target.value })}
              />
              <Input
                required
                disabled={Boolean(editingContact)}
                placeholder="Phone (e.g., 9603960337 or +919603960337) *"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
              <Input
                type="email"
                placeholder="Email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
              <div className="grid grid-cols-2 gap-2">
                <Input
                  placeholder="Location (e.g., Jubilee Hills)"
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                />
                <Input
                  placeholder="BHK (e.g., 3BHK)"
                  value={form.bhk_config}
                  onChange={(e) => setForm({ ...form, bhk_config: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  placeholder="Property Type (Villa/Apt)"
                  value={form.property_type}
                  onChange={(e) => setForm({ ...form, property_type: e.target.value })}
                />
                <Input
                  placeholder="Budget Range"
                  value={form.budget_range}
                  onChange={(e) => setForm({ ...form, budget_range: e.target.value })}
                />
              </div>
              <Textarea
                placeholder="Interior Requirements"
                value={form.interior_requirements}
                onChange={(e) => setForm({ ...form, interior_requirements: e.target.value })}
              />
              <label className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  checked={form.marketing_consent}
                  onChange={(e) => setForm({ ...form, marketing_consent: e.target.checked })}
                />
                <span>Customer explicitly opted in to WhatsApp marketing</span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setShowFormModal(false)}>Cancel</Button>
                <Button type="submit">{editingContact ? 'Update Contact' : 'Save Contact'}</Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Tags Modal */}
      {showTagsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-sm p-5 space-y-3 text-xs">
            <h3 className="text-sm font-semibold">Manage Contact Tags</h3>
            <form onSubmit={handleCreateTag} className="flex gap-2">
              <Input required placeholder="New tag name (e.g., 3BHK Lead)" value={newTagName} onChange={(e) => setNewTagName(e.target.value)} />
              <Button type="submit" size="sm">Add</Button>
            </form>
            <div className="max-h-48 overflow-y-auto divide-y divide-[var(--border)]">
              {tags.map((t) => (
                <div key={t.id} className="flex items-center justify-between py-1.5">
                  <Badge variant="accent">{t.name}</Badge>
                  <button
                    className="text-red-500 hover:underline"
                    onClick={async () => {
                      await fetch(`/api/tags?id=${t.id}`, { method: 'DELETE' });
                      queryClient.invalidateQueries({ queryKey: ['tags'] });
                    }}
                  >
                    Delete
                  </button>
                </div>
              ))}
            </div>
            <div className="flex justify-end">
              <Button variant="outline" size="sm" onClick={() => setShowTagsModal(false)}>Close</Button>
            </div>
          </Card>
        </div>
      )}

      {/* Import Modal */}
      {showImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-lg p-5 space-y-3">
            <h3 className="text-sm font-semibold">Import Contacts (CSV / Excel)</h3>
            <p className="text-xs text-[var(--muted-foreground)]">
              Imported contacts are never marked as opted-in automatically. Phone numbers are normalized to E.164 (+91 default for 10-digit Indian numbers).
            </p>
            <input type="file" accept=".csv,.xlsx,.xls" onChange={handleFileParse} className="text-xs" />
            <Input
              placeholder="Optional Marketing List / Tag name (e.g., New Year 2027)"
              value={importTagName}
              onChange={(e) => setImportTagName(e.target.value)}
            />

            {importColumns.length > 0 && (
              <div className="space-y-2 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block mb-1">Name Column</label>
                    <Select value={colMap.display_name} onChange={(e) => setColMap({ ...colMap, display_name: e.target.value })}>
                      <option value="">None</option>
                      {importColumns.map((c) => <option key={c} value={c}>{c}</option>)}
                    </Select>
                  </div>
                  <div>
                    <label className="block mb-1">Phone Column *</label>
                    <Select value={colMap.phone} onChange={(e) => setColMap({ ...colMap, phone: e.target.value })}>
                      {importColumns.map((c) => <option key={c} value={c}>{c}</option>)}
                    </Select>
                  </div>
                </div>
                <p className="text-[var(--muted-foreground)]">Previewing {importRows.length} rows ready for validation.</p>
              </div>
            )}

            {importResult && (
              <div className="rounded bg-green-500/10 p-3 text-xs">
                Imported: <strong>{importResult.imported}</strong> • Duplicates skipped: <strong>{importResult.duplicates}</strong> • Invalid: <strong>{importResult.invalid}</strong>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setShowImport(false)}>Close</Button>
              <Button onClick={handleImportSubmit} disabled={importRows.length === 0}>Run Import</Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
