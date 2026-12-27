'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import * as XLSX from 'xlsx';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { Download } from 'lucide-react';
import { Button, Card, Select } from '@/components/ui/primitives';

export default function AnalyticsPage() {
  const [range, setRange] = useState('30d');

  const { data } = useQuery({
    queryKey: ['analytics-page', range],
    queryFn: async () => {
      const res = await fetch(`/api/analytics?range=${range}`);
      const json = await res.json();
      return json.ok ? json.data : null;
    },
  });

  const kpis = data?.kpis ?? {};
  const funnelData = [
    { stage: 'Sent', count: kpis.messagesSent ?? 0 },
    { stage: 'Delivered', count: kpis.messagesDelivered ?? 0 },
    { stage: 'Read', count: kpis.messagesRead ?? 0 },
    { stage: 'Failed', count: kpis.failedMessages ?? 0 },
  ];

  const handleExport = () => {
    const ws = XLSX.utils.json_to_sheet(data?.dailySeries ?? []);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'MessageAnalytics');
    XLSX.writeFile(wb, `apple_interiors_analytics_${range}.csv`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Analytics & Reporting</h1>
          <p className="text-xs text-[var(--muted-foreground)]">
            Calculated directly from stored message, campaign, and automation records
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={range} onChange={(e) => setRange(e.target.value)} className="w-40">
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
          </Select>
          <Button variant="outline" size="sm" onClick={handleExport}>
            <Download className="h-4 w-4" /> Export CSV
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="text-xs text-[var(--muted-foreground)]">Delivery Rate</div>
          <div className="mt-1 text-2xl font-semibold">{kpis.deliveryRate ?? 0}%</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-[var(--muted-foreground)]">Read Rate</div>
          <div className="mt-1 text-2xl font-semibold">{kpis.readRate ?? 0}%</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-[var(--muted-foreground)]">Incoming Messages</div>
          <div className="mt-1 text-2xl font-semibold">{kpis.messagesReceived ?? 0}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-[var(--muted-foreground)]">Automation Executions</div>
          <div className="mt-1 text-2xl font-semibold">{kpis.automationExecutions ?? 0}</div>
        </Card>
      </div>

      <Card className="p-4">
        <div className="mb-3 text-xs font-semibold">Message Delivery Funnel</div>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={funnelData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="stage" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip />
              <Bar dataKey="count" fill="#EAB308" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </div>
  );
}
