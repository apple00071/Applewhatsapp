'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus } from 'lucide-react';
import { getRoleLabel, type EmployeeRole } from '@/lib/rbac';
import { Badge, Button, Card, Input, Select } from '@/components/ui/primitives';

interface TeamMember {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  is_active: boolean;
  user_roles: Array<{ role: EmployeeRole }> | { role: EmployeeRole } | null;
}

export default function TeamPage() {
  const queryClient = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    password: '',
    role: 'SALES_EXECUTIVE' as EmployeeRole,
  });

  const { data: members = [] } = useQuery<TeamMember[]>({
    queryKey: ['team'],
    queryFn: async () => {
      const res = await fetch('/api/team');
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      return json.data;
    },
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/team', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    const json = await res.json();
    if (!json.ok) return toast.error(json.error);
    toast.success('Employee account created');
    setShowCreate(false);
    setForm({ full_name: '', email: '', password: '', role: 'SALES_EXECUTIVE' });
    queryClient.invalidateQueries({ queryKey: ['team'] });
  };

  const toggleActive = async (m: TeamMember) => {
    const res = await fetch('/api/team', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: m.id, is_active: !m.is_active }),
    });
    const json = await res.json();
    if (!json.ok) return toast.error(json.error);
    toast.success(m.is_active ? 'Employee deactivated' : 'Employee activated');
    queryClient.invalidateQueries({ queryKey: ['team'] });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">Team Members</h1>
          <p className="text-xs text-[var(--muted-foreground)]">
            Private employee accounts & role-based access control (public signups disabled)
          </p>
        </div>
        <Button size="sm" onClick={() => setShowCreate(true)}>
          <Plus className="h-4 w-4" /> Add Employee
        </Button>
      </div>

      <Card className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--muted-foreground)]">
            <tr>
              <th className="px-4 py-2.5">Name</th>
              <th className="px-4 py-2.5">Email</th>
              <th className="px-4 py-2.5">Role</th>
              <th className="px-4 py-2.5">Status</th>
              <th className="px-4 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {members.map((m) => {
              const role = Array.isArray(m.user_roles) ? m.user_roles[0]?.role : m.user_roles?.role;
              return (
                <tr key={m.id}>
                  <td className="px-4 py-2.5 font-medium">{m.full_name}</td>
                  <td className="px-4 py-2.5">{m.email}</td>
                  <td className="px-4 py-2.5">
                    <Badge variant="accent">{role ? getRoleLabel(role) : 'Unassigned'}</Badge>
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge variant={m.is_active ? 'success' : 'danger'}>
                      {m.is_active ? 'Active' : 'Inactive'}
                    </Badge>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <Button size="sm" variant="outline" onClick={() => toggleActive(m)}>
                      {m.is_active ? 'Deactivate' : 'Activate'}
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-md p-5">
            <h3 className="text-sm font-semibold mb-3">Create Employee Account</h3>
            <form onSubmit={handleCreate} className="space-y-3 text-xs">
              <Input required placeholder="Full Name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
              <Input required type="email" placeholder="Work Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              <Input required type="password" minLength={8} placeholder="Temporary Password (min 8 chars)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as EmployeeRole })}>
                <option value="SUPER_ADMIN">Super Admin</option>
                <option value="MANAGER">Manager</option>
                <option value="SALES_EXECUTIVE">Sales Executive</option>
                <option value="CAMPAIGN_MANAGER">Campaign Manager</option>
                <option value="VIEWER">Viewer</option>
              </Select>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
                <Button type="submit">Create Employee</Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
