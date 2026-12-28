import { tasks } from '@trigger.dev/sdk/v3';
import { createAdminClient } from '@/lib/supabase/admin';
import { serverEnv } from '@/lib/env';
import {
  evaluateCondition,
  type EvaluationContext,
  type WorkflowEdge,
  type WorkflowNode,
} from '@/lib/automations/engine';
import {
  sendCtaUrlMessage,
  sendInteractiveButtons,
  sendTemplateMessage,
  sendTextMessage,
} from '@/lib/whatsapp/client';
import { getServiceWindowStatus } from '@/lib/whatsapp/window';

export async function triggerInboundAutomations(params: {
  triggerType: 'first_customer_message' | 'new_incoming_message' | 'keyword_received' | 'button_clicked';
  contactId: string;
  conversationId: string;
  triggerEventId: string;
  messageText?: string;
}) {
  const admin = createAdminClient();

  const [{ data: conv }, { data: contact }, { data: automations }] = await Promise.all([
    admin
      .from('conversations')
      .select('id, automation_paused, last_customer_message_at, assigned_to')
      .eq('id', params.conversationId)
      .single(),
    admin
      .from('contacts')
      .select('id, phone_e164, display_name, first_name, marketing_consent, opt_out')
      .eq('id', params.contactId)
      .single(),
    admin
      .from('automations')
      .select('*')
      .eq('is_active', true),
  ]);

  if (!conv || !contact || conv.automation_paused || contact.opt_out) {
    return { triggered: 0 };
  }

  const evalCtx: EvaluationContext = {
    marketingConsent: contact.marketing_consent,
    optOut: contact.opt_out,
    lastCustomerMessageAt: conv.last_customer_message_at,
    messageText: params.messageText,
    hasReplied: true,
  };

  let triggered = 0;

  for (const auto of automations ?? []) {
    const nodes = (auto.nodes as WorkflowNode[]) ?? [];
    const edges = (auto.edges as WorkflowEdge[]) ?? [];
    const triggerNode = nodes.find((n) => n.type === 'trigger');
    if (!triggerNode) continue;

    const nodeTriggerType = String(triggerNode.data?.triggerType ?? auto.trigger_type);
    const matchesTrigger =
      nodeTriggerType === params.triggerType ||
      (nodeTriggerType === 'new_incoming_message' && params.triggerType === 'first_customer_message');

    if (!matchesTrigger) continue;

    // Deduplicate execution per automation + triggerEventId
    const { data: exec, error: execErr } = await admin
      .from('automation_executions')
      .insert({
        automation_id: auto.id,
        version: auto.active_version ?? 1,
        contact_id: contact.id,
        conversation_id: conv.id,
        trigger_event_id: params.triggerEventId,
        status: 'running',
        current_node_id: triggerNode.id,
      })
      .select('id')
      .single();

    if (execErr || !exec) continue;
    triggered++;

    await walkWorkflowFromNode({
      admin,
      executionId: exec.id,
      nodes,
      edges,
      currentNodeId: triggerNode.id,
      contact,
      conversation: conv,
      evalCtx,
      visited: new Set<string>(),
    });
  }

  return { triggered };
}

async function walkWorkflowFromNode(params: {
  admin: ReturnType<typeof createAdminClient>;
  executionId: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  currentNodeId: string;
  contact: { id: string; phone_e164: string; display_name: string; first_name: string | null };
  conversation: { id: string; last_customer_message_at: string | null };
  evalCtx: EvaluationContext;
  visited: Set<string>;
}) {
  const { admin, executionId, nodes, edges, currentNodeId, contact, conversation, evalCtx, visited } = params;
  if (visited.has(currentNodeId)) return;
  visited.add(currentNodeId);

  const outgoing = edges.filter((e) => e.source === currentNodeId);
  for (const edge of outgoing) {
    const nextNode = nodes.find((n) => n.id === edge.target);
    if (!nextNode) continue;

    const data = nextNode.data ?? {};

    if (nextNode.type === 'condition') {
      const passed = evaluateCondition(String(data.conditionType ?? ''), data, evalCtx);
      await admin.from('automation_execution_steps').insert({
        execution_id: executionId,
        node_id: nextNode.id,
        node_type: 'condition',
        status: 'completed',
        output_data: { passed },
      });

      const branchEdges = edges.filter((e) => e.source === nextNode.id);
      const matching = branchEdges.filter(
        (e) => !e.label || String(e.label).toLowerCase() === String(passed)
      );
      for (const bEdge of matching) {
        await walkWorkflowFromNode({
          ...params,
          currentNodeId: bEdge.target,
        });
      }
      continue;
    }

    if (nextNode.type === 'flow_control') {
      const flowType = String(data.flowType ?? 'end');
      if (flowType === 'delay' || flowType === 'wait_for_response') {
        const delaySeconds = Number(data.delayMinutes ?? data.timeoutMinutes ?? 60) * 60;
        const nextAfterDelay = edges.find((e) => e.source === nextNode.id)?.target;
        await admin
          .from('automation_executions')
          .update({ status: 'waiting', current_node_id: nextNode.id })
          .eq('id', executionId);

        if (nextAfterDelay && serverEnv.app.triggerSecretKey) {
          await tasks.trigger('automation-delay-resume', {
            executionId,
            delaySeconds,
            nextNodeId: nextAfterDelay,
          });
        }
        return;
      }
      await admin
        .from('automation_executions')
        .update({ status: 'completed', completed_at: new Date().toISOString() })
        .eq('id', executionId);
      return;
    }

    if (nextNode.type === 'action') {
      const actionType = String(data.actionType ?? 'send_text');
      const winOpen = getServiceWindowStatus(conversation.last_customer_message_at).isOpen;

      if (actionType === 'send_text' && winOpen && data.body) {
        const res = await sendTextMessage({ to: contact.phone_e164, body: String(data.body) });
        if (res.success) {
          await recordOutboundAutomationMsg(admin, conversation.id, contact.id, res.wamid, String(data.body));
        }
      } else if (actionType === 'send_interactive_buttons' && winOpen && data.body && Array.isArray(data.buttons)) {
        const btns = (data.buttons as string[]).slice(0, 3).map((b, idx) => ({ id: `btn_${idx}`, title: String(b) }));
        const res = await sendInteractiveButtons({ to: contact.phone_e164, body: String(data.body), buttons: btns });
        if (res.success) {
          await recordOutboundAutomationMsg(admin, conversation.id, contact.id, res.wamid, String(data.body));
        }
      } else if (actionType === 'send_cta_url' && winOpen && data.body && data.url) {
        const res = await sendCtaUrlMessage({
          to: contact.phone_e164,
          body: String(data.body),
          buttonText: String(data.buttonText ?? 'Visit Website'),
          url: String(data.url),
        });
        if (res.success) {
          await recordOutboundAutomationMsg(admin, conversation.id, contact.id, res.wamid, String(data.body));
        }
      } else if (actionType === 'send_template' && data.templateName) {
        const res = await sendTemplateMessage({
          to: contact.phone_e164,
          templateName: String(data.templateName),
          languageCode: 'en',
          components: [{ type: 'body', parameters: [{ type: 'text', text: contact.first_name || contact.display_name || 'Customer' }] }],
        });
        if (res.success) {
          await recordOutboundAutomationMsg(admin, conversation.id, contact.id, res.wamid, `Template: ${data.templateName}`);
        }
      }

      await admin.from('automation_execution_steps').insert({
        execution_id: executionId,
        node_id: nextNode.id,
        node_type: 'action',
        status: 'completed',
      });

      await walkWorkflowFromNode({ ...params, currentNodeId: nextNode.id });
    }
  }

  await admin
    .from('automation_executions')
    .update({ status: 'completed', completed_at: new Date().toISOString() })
    .eq('id', executionId);
}

async function recordOutboundAutomationMsg(
  admin: ReturnType<typeof createAdminClient>,
  conversationId: string,
  contactId: string,
  wamid: string | undefined,
  body: string
) {
  const now = new Date().toISOString();
  await admin.from('messages').insert({
    conversation_id: conversationId,
    contact_id: contactId,
    wamid: wamid ?? null,
    direction: 'outbound',
    source: 'automation',
    message_type: 'text',
    body,
    status: 'accepted',
    status_updated_at: now,
  });
  await admin
    .from('conversations')
    .update({ last_message_at: now, last_message_preview: body.slice(0, 140) })
    .eq('id', conversationId);
}
