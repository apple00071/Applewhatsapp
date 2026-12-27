'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as XLSX from 'xlsx';
import { toast } from 'sonner';
import { Plus, Upload, Download, Search, Trash2 } from 'lucide-react';
import { formatDateTimeIST } from '@/lib/utils';
import { Badge, Button, Card, EmptyState, Input, Select } from '@/components/ui/primitives';

interface ContactRow {
  id: string;
  display_name: string;
  phone_e164: string;
  email: string | null;
  location: string | null;
  bhk_config: string | null;
  lead_source: string | null;
  lead_status: string | null;
  marketing_consent: boolean;
  opt_out: boolean;
  created_at: string;
}

export default function ContactsPage() {
  const queryClient = useQueryClient();
  const [q, setQ] = useState('');
  const [optOutFilter, setOptOutFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [form, setForm] = useState({
    display_name: '',
    phone: '',
    email: '',
    location: '',
    bhk_config: '',
    interior_requirements: '',
    marketing_consent: false,
  });

  const [importRows, setImportRows] = useState<Record<string, string>[]>([]);
  const [importColumns, setImportColumns] = useState<string[]>([]);
  const [colMap, setColMap] = useState({ display_name: '', phone: '', email: '', location: '', bhk_config: '' });
  const [importResult, setImportResult] = useState<{ imported: number; duplicates: number; invalid: number } | null>(null);

  const { data, isLoading } = useQuery<{ items: ContactRow[]; total: number }>({
    queryKey: ['contacts', q, optOutFilter],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (optOutFilter) params.set('optOut', optOutFilter);
      const res = await fetch(`/api/contacts?${params.toString()}`);
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      return json.data;
    },
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    const json = await res.json();
    if (!json.ok) {
      toast.error(json.error);
      return;
    }
    toast.success('Contact created');
    setShowCreate(false);
    setForm({ display_name: '', phone: '', email: '', location: '', bhk_config: '', interior_requirements: '', marketing_consent: false });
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
      body: JSON.stringify({ rows: mapped }),
    });
    const json = await res.json();
    if (!json.ok) return toast.error(json.error);
    setImportResult(json.data);
    toast.success(`Imported ${json.data.imported} contacts`);
    queryClient.invalidateQueries({ queryKey: ['contacts'] });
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
            E.164 WhatsApp directory with explicit consent & opt-out suppression
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleExportCsv}>
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Button variant="outline" size="sm" onClick={() => setShowImport(true)}>
            <Upload className="h-4 w-4" /> Import CSV/Excel
          </Button>
          <Button size="sm" onClick={() => setShowCreate(true)}>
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
        <Select value={optOutFilter} onChange={(e) => setOptOutFilter(e.target.value)} className="w-44">
          <option value="">All Statuses</option>
          <option value="false">Active (Not Opted Out)</option>
          <option value="true">Opted Out</option>
        </Select>
      </Card>

      {isLoading ? (
        <Card className="p-8 text-center text-xs text-[var(--muted-foreground)]">Loading contacts...</Card>
      ) : items.length === 0 ? (
        <EmptyState
          title="No contacts found"
          description="Add a customer manually or import a CSV/Excel contact list."
          action={<Button size="sm" onClick={() => setShowCreate(true)}>Add Contact</Button>}
        />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--muted-foreground)]">
              <tr>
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
                    <Button variant="ghost" size="sm" onClick={() => handleDelete(c.id)}>
                      <Trash2 className="h-3.5 w-3.5 text-red-500" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* Create Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-md p-5">
            <h3 className="text-sm font-semibold mb-3">Add Customer Contact</h3>
            <form onSubmit={handleCreate} className="space-y-3 text-xs">
              <Input
                required
                placeholder="Full Name *"
                value={form.display_name}
                onChange={(e) => setForm({ ...form, display_name: e.target.value })}
              />
              <Input
                required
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
              <label className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  checked={form.marketing_consent}
                  onChange={(e) => setForm({ ...form, marketing_consent: e.target.checked })}
                />
                <span>Customer explicitly opted in to WhatsApp marketing</span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
                <Button type="submit">Save Contact</Button>
              </div>
            </form>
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
