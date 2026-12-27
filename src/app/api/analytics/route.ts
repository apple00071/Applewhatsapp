import { NextRequest } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { apiOk, apiError } from '@/lib/api-response';
import { createAdminClient } from '@/lib/supabase/admin';

function resolveDateRange(range: string, fromParam?: string | null, toParam?: string | null) {
  const now = new Date();
  let start = new Date(now);
  let end = new Date(now);

  if (range === 'today') {
    start.setHours(0, 0, 0, 0);
  } else if (range === 'yesterday') {
    start.setDate(start.getDate() - 1);
    start.setHours(0, 0, 0, 0);
    end = new Date(start);
    end.setHours(23, 59, 59, 999);
  } else if (range === '7d') {
    start.setDate(start.getDate() - 7);
  } else if (range === 'custom' && fromParam && toParam) {
    start = new Date(fromParam);
    end = new Date(toParam);
  } else {
    start.setDate(start.getDate() - 30);
  }

  return { startIso: start.toISOString(), endIso: end.toISOString() };
}

export async function GET(request: NextRequest) {
  const auth = await requireApiAuth('dashboard:view');
  if (!auth.ok) return auth.response;

  const { searchParams } = request.nextUrl;
  const range = searchParams.get('range') ?? '30d';
  const { startIso, endIso } = resolveDateRange(range, searchParams.get('from'), searchParams.get('to'));

  const admin = createAdminClient();

  try {
    const [
      { count: totalContacts },
      { count: newContacts },
      { count: activeConversations },
      { count: unreadConversations },
      { count: unassignedConversations },
      { data: messages },
      { data: campaigns },
      { data: automations },
      { data: executions },
      { data: recentConversations },
    ] = await Promise.all([
      admin.from('contacts').select('id', { count: 'exact', head: true }),
      admin.from('contacts').select('id', { count: 'exact', head: true }).gte('created_at', startIso).lte('created_at', endIso),
      admin.from('conversations').select('id', { count: 'exact', head: true }).in('status', ['open', 'pending']),
      admin.from('conversations').select('id', { count: 'exact', head: true }).gt('unread_count', 0),
      admin.from('conversations').select('id', { count: 'exact', head: true }).is('assigned_to', null).in('status', ['open', 'pending']),
      admin.from('messages').select('direction, status, created_at, error_code').gte('created_at', startIso).lte('created_at', endIso),
      admin.from('campaigns').select('id, name, status, eligible_recipients, sent_count, delivered_count, read_count, failed_count, estimated_cost_inr, created_at').order('created_at', { ascending: false }).limit(10),
      admin.from('automations').select('id, name, is_active'),
      admin.from('automation_executions').select('status').gte('started_at', startIso).lte('started_at', endIso),
      admin.from('conversations').select('id, status, last_message_preview, last_message_at, unread_count, contacts(display_name, phone_e164)').order('last_message_at', { ascending: false, nullsFirst: false }).limit(5),
    ]);

    const msgList = messages ?? [];
    const outbound = msgList.filter((m) => m.direction === 'outbound');
    const inbound = msgList.filter((m) => m.direction === 'inbound');
    const delivered = outbound.filter((m) => m.status === 'delivered' || m.status === 'read').length;
    const read = outbound.filter((m) => m.status === 'read').length;
    const failed = outbound.filter((m) => m.status === 'failed').length;

    // Group daily incoming & outgoing
    const dailyMap = new Map<string, { date: string; incoming: number; outgoing: number }>();
    for (const m of msgList) {
      const day = m.created_at.slice(0, 10);
      const entry = dailyMap.get(day) ?? { date: day, incoming: 0, outgoing: 0 };
      if (m.direction === 'inbound') entry.incoming++;
      else entry.outgoing++;
      dailyMap.set(day, entry);
    }

    const dailySeries = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));
    const estimatedSpend = (campaigns ?? []).reduce((sum, c) => sum + Number(c.estimated_cost_inr ?? 0), 0);

    return apiOk({
      kpis: {
        totalContacts: totalContacts ?? 0,
        newContacts: newContacts ?? 0,
        activeConversations: activeConversations ?? 0,
        unreadConversations: unreadConversations ?? 0,
        unassignedConversations: unassignedConversations ?? 0,
        messagesSent: outbound.length,
        messagesReceived: inbound.length,
        messagesDelivered: delivered,
        messagesRead: read,
        failedMessages: failed,
        deliveryRate: outbound.length > 0 ? Math.round((delivered / outbound.length) * 100) : 0,
        readRate: outbound.length > 0 ? Math.round((read / outbound.length) * 100) : 0,
        activeCampaigns: (campaigns ?? []).filter((c) => c.status === 'running').length,
        scheduledCampaigns: (campaigns ?? []).filter((c) => c.status === 'scheduled').length,
        runningAutomations: (automations ?? []).filter((a) => a.is_active).length,
        automationExecutions: (executions ?? []).length,
        estimatedSpendInr: estimatedSpend,
      },
      dailySeries,
      recentCampaigns: campaigns ?? [],
      recentConversations: recentConversations ?? [],
    });
  } catch (err) {
    return apiError(err instanceof Error ? err.message : 'Failed to compute analytics', 500);
  }
}
