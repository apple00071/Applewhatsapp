import { getServiceWindowStatus } from '@/lib/whatsapp/window';

export interface WorkflowNode {
  id: string;
  type: 'trigger' | 'condition' | 'action' | 'flow_control' | string;
  position: { x: number; y: number };
  data: Record<string, unknown>;
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Validates that a workflow graph has a trigger node and no cycles (prevents infinite loops).
 */
export function validateWorkflowGraph(nodes: WorkflowNode[], edges: WorkflowEdge[]): ValidationResult {
  const errors: string[] = [];
  const triggers = nodes.filter((n) => n.type === 'trigger');
  if (triggers.length === 0) {
    errors.push('Workflow must contain at least one Trigger node.');
  }

  // Cycle detection via DFS
  const adj = new Map<string, string[]>();
  for (const n of nodes) adj.set(n.id, []);
  for (const e of edges) {
    adj.get(e.source)?.push(e.target);
  }

  const state = new Map<string, 'visiting' | 'visited'>();
  function hasCycle(nodeId: string): boolean {
    if (state.get(nodeId) === 'visiting') return true;
    if (state.get(nodeId) === 'visited') return false;
    state.set(nodeId, 'visiting');
    for (const next of adj.get(nodeId) ?? []) {
      if (hasCycle(next)) return true;
    }
    state.set(nodeId, 'visited');
    return false;
  }

  for (const n of nodes) {
    if (hasCycle(n.id)) {
      errors.push('Workflow contains a cycle/loop. Remove circular connections to prevent infinite execution.');
      break;
    }
  }

  return { valid: errors.length === 0, errors };
}

export interface EvaluationContext {
  marketingConsent?: boolean;
  optOut?: boolean;
  lastCustomerMessageAt?: string | null;
  tags?: string[];
  messageText?: string;
  hasReplied?: boolean;
  crmLeadStatus?: string;
  now?: Date;
}

export function evaluateCondition(
  conditionType: string,
  data: Record<string, unknown>,
  ctx: EvaluationContext
): boolean {
  switch (conditionType) {
    case 'customer_opted_in':
      return Boolean(ctx.marketingConsent) && !ctx.optOut;
    case 'service_window_active':
      return getServiceWindowStatus(ctx.lastCustomerMessageAt, ctx.now).isOpen;
    case 'customer_replied':
      return Boolean(ctx.hasReplied);
    case 'contact_has_tag': {
      const tag = String(data.tag ?? '').toLowerCase();
      return (ctx.tags ?? []).some((t) => t.toLowerCase() === tag);
    }
    case 'message_contains_keyword': {
      const kw = String(data.keyword ?? '').toLowerCase();
      return Boolean(kw && ctx.messageText?.toLowerCase().includes(kw));
    }
    case 'crm_lead_status':
      return ctx.crmLeadStatus === String(data.expectedStatus ?? '');
    case 'business_hours': {
      const now = ctx.now ?? new Date();
      const istString = now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata', hour12: false });
      const istDate = new Date(istString);
      const day = istDate.getDay(); // 0 = Sun
      const hour = istDate.getHours();
      const minute = istDate.getMinutes();
      const mins = hour * 60 + minute;
      return day >= 1 && day <= 6 && mins >= 9 * 60 + 30 && mins <= 19 * 60;
    }
    default:
      return true;
  }
}
