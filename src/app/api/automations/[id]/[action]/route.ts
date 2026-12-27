import { NextRequest } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { apiOk, apiError } from '@/lib/api-response';
import { createAdminClient } from '@/lib/supabase/admin';
import { validateWorkflowGraph, type WorkflowEdge, type WorkflowNode } from '@/lib/automations/engine';
import { recordAuditLog } from '@/lib/audit';

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string; action: string }> }
) {
  const auth = await requireApiAuth('automations:write');
  if (!auth.ok) return auth.response;

  const { id, action } = await context.params;
  if (!['publish', 'test'].includes(action)) {
    return apiError('Invalid automation action', 400);
  }

  const admin = createAdminClient();
  const { data: auto, error } = await admin.from('automations').select('*').eq('id', id).single();
  if (error || !auto) return apiError('Automation not found', 404);

  const nodes = (auto.nodes as WorkflowNode[]) ?? [];
  const edges = (auto.edges as WorkflowEdge[]) ?? [];
  const validation = validateWorkflowGraph(nodes, edges);

  if (!validation.valid) {
    return apiError(validation.errors.join(' '), 400);
  }

  if (action === 'publish') {
    const nextVersion = (auto.active_version ?? 1) + 1;
    await admin.from('automation_versions').insert({
      automation_id: id,
      version: nextVersion,
      nodes,
      edges,
      published_by: auth.ctx.userId,
    });
    await admin
      .from('automations')
      .update({ active_version: nextVersion, is_active: true })
      .eq('id', id);

    await recordAuditLog({
      actorId: auth.ctx.userId,
      action: 'automation.publish',
      resourceType: 'automation',
      resourceId: id,
      metadata: { version: nextVersion },
    });

    return apiOk({ published: true, version: nextVersion });
  }

  // Test mode dry-run simulation
  const steps = nodes.map((n) => ({
    nodeId: n.id,
    type: n.type,
    label: String(n.data?.label ?? n.id),
    status: 'simulated_ok',
  }));

  return apiOk({
    testMode: true,
    valid: true,
    stepsExecuted: steps,
  });
}
