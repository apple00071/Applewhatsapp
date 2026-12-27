'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { MessageSquare, Users, Megaphone, Workflow, CheckCircle2, AlertTriangle } from 'lucide-react';
import { formatCurrencyINR, formatDateTimeIST } from '@/lib/utils';
import { Badge, Card, Select, Skeleton } from '@/components/ui/primitives';

export default function DashboardPage() {
  const [range, setRange] = useState('30d');

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard-analytics', range],
    queryFn: async () => {
      const res = await fetch(`/api/analytics?range=${range}`);
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      return json.data;
    },
  });

  const { data: conn } = useQuery({
    queryKey: ['wa-connection-summary'],
    queryFn: async () => {
      const res = await fetch('/api/whatsapp/connection');
      const json = await res.json();
      return json.ok ? json.data : null;
    },
  });

  const kpis = data?.kpis;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Dashboard</h1>
          <p className="text-xs text-[var(--muted-foreground)]">
            Apple Interiors Hyderabad • Live WhatsApp Operations
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={range} onChange={(e) => setRange(e.target.value)} className="w-40">
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
          </Select>
        </div>
      </div>

      {/* KPI Grid */}
      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-24" />)}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-4">
            <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
              <span>Total Contacts</span>
              <Users className="h-4 w-4 text-[#EAB308]" />
            </div>
            <div className="mt-1.5 text-2xl font-semibold">{kpis?.totalContacts ?? 0}</div>
            <div className="mt-1 text-[11px] text-[var(--muted-foreground)]">
              +{kpis?.newContacts ?? 0} in selected period
            </div>
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
              <span>Active Conversations</span>
              <MessageSquare className="h-4 w-4 text-green-600" />
            </div>
            <div className="mt-1.5 text-2xl font-semibold">{kpis?.activeConversations ?? 0}</div>
            <div className="mt-1 text-[11px] text-[var(--muted-foreground)]">
              {kpis?.unreadConversations ?? 0} unread • {kpis?.unassignedConversations ?? 0} unassigned
            </div>
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
              <span>Messages Sent / Delivered</span>
              <Megaphone className="h-4 w-4 text-[#EAB308]" />
            </div>
            <div className="mt-1.5 text-2xl font-semibold">
              {kpis?.messagesSent ?? 0} / {kpis?.messagesDelivered ?? 0}
            </div>
            <div className="mt-1 text-[11px] text-[var(--muted-foreground)]">
              {kpis?.deliveryRate ?? 0}% delivered • {kpis?.readRate ?? 0}% read • {kpis?.failedMessages ?? 0} failed
            </div>
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
              <span>Automations & Spend</span>
              <Workflow className="h-4 w-4 text-green-600" />
            </div>
            <div className="mt-1.5 text-2xl font-semibold">{kpis?.runningAutomations ?? 0} Active</div>
            <div className="mt-1 text-[11px] text-[var(--muted-foreground)]">
              Est. spend: {formatCurrencyINR(kpis?.estimatedSpendInr ?? 0)}
            </div>
          </Card>
        </div>
      )}

      {/* Chart + Connection Status */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-4 lg:col-span-2">
          <div className="mb-3 text-xs font-semibold">Daily Incoming vs Outgoing Messages</div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data?.dailySeries ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Area type="monotone" dataKey="incoming" stroke="#EAB308" fill="#EAB308" fillOpacity={0.2} name="Incoming" />
                <Area type="monotone" dataKey="outgoing" stroke="#16A34A" fill="#16A34A" fillOpacity={0.2} name="Outgoing" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-4 space-y-3 text-xs">
          <div className="text-xs font-semibold">WhatsApp Cloud API Status</div>
          <div className="flex items-center gap-2">
            {conn?.configured ? (
              <Badge variant="success"><CheckCircle2 className="h-3 w-3" /> Token Configured</Badge>
            ) : (
              <Badge variant="warning"><AlertTriangle className="h-3 w-3" /> Token Not Set</Badge>
            )}
            <Badge variant="outline">{conn?.apiVersion ?? 'v25.0'}</Badge>
          </div>
          <div className="space-y-1.5 text-[var(--muted-foreground)]">
            <div>Number: <span className="text-[var(--foreground)] font-medium">+91 96039 60337</span></div>
            <div>Quality Rating: <span className="text-[var(--foreground)] font-medium">{conn?.phoneDetails?.quality_rating ?? 'Pending check'}</span></div>
            <div>Messaging Tier: <span className="text-[var(--foreground)] font-medium">{conn?.phoneDetails?.messaging_limit_tier ?? 'Pending check'}</span></div>
            <div>Last Webhook: <span className="text-[var(--foreground)]">{conn?.lastWebhook?.received_at ? formatDateTimeIST(conn.lastWebhook.received_at) : 'None yet'}</span></div>
          </div>
        </Card>
      </div>

      {/* Recent Conversations & Campaigns */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold">Recent Conversations</span>
            <Link href="/inbox" className="text-xs text-[#CA8A04] hover:underline">Open Inbox</Link>
          </div>
          <div className="divide-y divide-[var(--border)] text-xs">
            {(data?.recentConversations ?? []).length === 0 ? (
              <div className="py-6 text-center text-[var(--muted-foreground)]">No conversations yet.</div>
            ) : (
              data.recentConversations.map((c: { id: string; last_message_preview: string; contacts?: { display_name: string } }) => (
                <div key={c.id} className="py-2 flex justify-between gap-2">
                  <span className="font-medium">{c.contacts?.display_name ?? 'Customer'}</span>
                  <span className="truncate text-[var(--muted-foreground)] max-w-[240px]">{c.last_message_preview}</span>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card className="p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold">Recent Campaigns</span>
            <Link href="/campaigns" className="text-xs text-[#CA8A04] hover:underline">View All</Link>
          </div>
          <div className="divide-y divide-[var(--border)] text-xs">
            {(data?.recentCampaigns ?? []).slice(0, 5).length === 0 ? (
              <div className="py-6 text-center text-[var(--muted-foreground)]">No campaigns yet.</div>
            ) : (
              data.recentCampaigns.slice(0, 5).map((camp: { id: string; name: string; status: string; eligible_recipients: number }) => (
                <div key={camp.id} className="py-2 flex items-center justify-between">
                  <span className="font-medium">{camp.name}</span>
                  <Badge variant="outline">{camp.status} ({camp.eligible_recipients})</Badge>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
