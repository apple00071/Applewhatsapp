import { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { apiOk, apiError } from '@/lib/api-response';
import { createAdminClient } from '@/lib/supabase/admin';
import { validateWorkflowGraph, type WorkflowEdge, type WorkflowNode } from '@/lib/automations/engine';

const CreateAutomationSchema = z.object({
  name: z.string().min(2),
  description: z.string().optional(),
  trigger_type: z.string().default('new_incoming_message'),
});

export async function GET(request: NextRequest) {
  const auth = await requireApiAuth('automations:view');
  if (!auth.ok) return auth.response;

  const id = request.nextUrl.searchParams.get('id');
  const admin = createAdminClient();

  if (id) {
    const [{ data: automation, error }, { data: executions }] = await Promise.all([
      admin.from('automations').select('*').eq('id', id).single(),
      admin
        .from('automation_executions')
        .select('*')
        .eq('automation_id', id)
        .order('started_at', { ascending: false })
        .limit(25),
    ]);
    if (error || !automation) return apiError('Automation not found', 404);
    return apiOk({ automation, executions: executions ?? [] });
  }

  const { data, error } = await admin
    .from('automations')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) return apiError(error.message, 500);
  return apiOk(data ?? []);
}

export async function POST(request: NextRequest) {
  const auth = await requireApiAuth('automations:write');
  if (!auth.ok) return auth.response;

  const parsed = CreateAutomationSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return apiError('Invalid automation payload', 400, parsed.error.flatten());

  const admin = createAdminClient();
  const { data, error } = await admin
    .from('automations')
    .insert({
      name: parsed.data.name,
      description: parsed.data.description ?? null,
      trigger_type: parsed.data.trigger_type,
      is_active: false,
      nodes: [
        {
          id: 'n1',
          type: 'trigger',
          position: { x: 150, y: 60 },
          data: { label: 'Trigger', triggerType: parsed.data.trigger_type },
        },
      ],
      edges: [],
      created_by: auth.ctx.userId,
    })
    .select('*')
    .single();

  if (error) return apiError(error.message, 500);
  return apiOk(data, 201);
}

export async function PATCH(request: NextRequest) {
  const auth = await requireApiAuth('automations:write');
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => ({}))) as {
    id?: string;
    name?: string;
    description?: string;
    is_active?: boolean;
    nodes?: WorkflowNode[];
    edges?: WorkflowEdge[];
  };

  if (!body.id) return apiError('Automation id is required', 400);

  if (body.nodes && body.edges) {
    const validation = validateWorkflowGraph(body.nodes, body.edges);
    if (!validation.valid) {
      return apiError(validation.errors.join(' '), 400);
    }
  }

  const updates: Record<string, unknown> = {};
  if (body.name !== undefined) updates.name = body.name;
  if (body.description !== undefined) updates.description = body.description;
  if (typeof body.is_active === 'boolean') updates.is_active = body.is_active;
  if (body.nodes !== undefined) updates.nodes = body.nodes;
  if (body.edges !== undefined) updates.edges = body.edges;

  const admin = createAdminClient();
  const { data, error } = await admin.from('automations').update(updates).eq('id', body.id).select('*').single();
  if (error) return apiError(error.message, 500);
  return apiOk(data);
}
