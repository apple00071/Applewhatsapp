import { tasks } from '@trigger.dev/sdk/v3';
import { createAdminClient } from '@/lib/supabase/admin';
import { serverEnv } from '@/lib/env';
import {
  evaluateCondition,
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

export async function runInboundAutomations(params: {
  contactId: string;
  conversationId: string;
  phoneE164: string;
  displayName: string;
  marketingConsent: boolean;
  optOut: boolean;
  lastCustomerMessageAt: string | null;
  messageText: string;
  isFirstMessage: boolean;
  wamid: string;
}) {
  if (params.optOut) return;

  const admin = createAdminClient();
  const { data: conv } = await admin
    .from('conversations')
    .select('automation_paused')
    .eq('id', params.conversationId)
    .single();

  if (conv?.automation_paused) return;

  const { data: automations } = await admin
    .from('automations')
    .select('*')
    .eq('is_active', true);

  if (!automations || automations.length === 0) return;

  for (const auto of automations) {
    const triggerType = auto.trigger_type as string;
    const matchesTrigger =
      triggerType === 'new_incoming_message' ||
      (triggerType === 'first_customer_message' && params.isFirstMessage) ||
      triggerType === 'keyword_received' ||
      triggerType === 'button_clicked';

    if (!matchesTrigger) continue;

    // Deduplicate by (automation_id, trigger_event_id)
    const { data: exec, error: execErr } = await admin
      .from('automation_executions')
      .insert({
        automation_id: auto.id,
        version: auto.active_version ?? 1,
        contact_id: params.contactId,
        conversation_id: params.conversationId,
        trigger_event_id: params.wamid,
        status: 'running',
      })
      .select('id')
      .single();

    if (execErr || !exec) continue;

    const nodes = (auto.nodes as WorkflowNode[]) ?? [];
    const edges = (auto.edges as WorkflowEdge[]) ?? [];
    const triggerNode = nodes.find((n) => n.type === 'trigger');
    if (!triggerNode) continue;

    let currentNodeId: string | undefined = edges.find((e) => e.source === triggerNode.id)?.target;
    let steps = 0;

    while (currentNodeId && steps < 25) {
      steps++;
      const node = nodes.find((n) => n.id === currentNodeId);
      if (!node) break;

      const d = (node.data ?? {}) as Record<string, unknown>;

      if (node.type === 'condition') {
        const passed = evaluateCondition(String(d.conditionType ?? ''), d, {
          marketingConsent: params.marketingConsent,
          optOut: params.optOut,
          lastCustomerMessageAt: params.lastCustomerMessageAt,
          messageText: params.messageText,
          hasReplied: true,
        });
        await admin.from('automation_execution_steps').insert({
          execution_id: exec.id,
          node_id: node.id,
          node_type: node.type,
          status: 'completed',
          output_data: { passed },
        });
        const nextEdge = edges.find(
          (e) => e.source === node.id && (!e.label || e.label === String(passed))
        );
        currentNodeId = nextEdge?.target;
        continue;
      }

      if (node.type === 'flow_control') {
        const flowType = String(d.flowType ?? 'delay');
        if (flowType === 'end') break;
        const delayMinutes = Number(d.delayMinutes ?? d.timeoutMinutes ?? 60);
        const nextEdge = edges.find((e) => e.source === node.id);

        if (nextEdge?.target && serverEnv.app.triggerSecretKey) {
          try {
            await tasks.trigger('automation-delay-resume', {
              executionId: exec.id,
              delaySeconds: Math.max(10, delayMinutes * 60),
              nextNodeId: nextEdge.target,
            });
            await admin
              .from('automation_executions')
              .update({ status: 'waiting', current_node_id: nextEdge.target })
              .eq('id', exec.id);
          } catch {
            // Non-blocking
          }
        }
        return;
      }

      if (node.type === 'action') {
        const actionType = String(d.actionType ?? '');
        const win = getServiceWindowStatus(params.lastCustomerMessageAt);
        let sendResult: { success: boolean; wamid?: string } | null = null;
        let sentBody = '';

        if (actionType === 'send_text' && win.isOpen && d.body) {
          sentBody = String(d.body);
          sendResult = await sendTextMessage({ to: params.phoneE164, body: sentBody });
        } else if (actionType === 'send_interactive_buttons' && win.isOpen && Array.isArray(d.buttons)) {
          sentBody = String(d.body ?? 'Please select an option:');
          sendResult = await sendInteractiveButtons({
            to: params.phoneE164,
            body: sentBody,
            buttons: (d.buttons as string[]).slice(0, 3).map((title, idx) => ({
              id: `btn_${idx + 1}`,
              title: String(title),
            })),
          });
        } else if (actionType === 'send_cta_url' && win.isOpen && d.url && d.buttonText) {
          sentBody = String(d.body ?? 'Visit our website:');
          sendResult = await sendCtaUrlMessage({
            to: params.phoneE164,
            body: sentBody,
            buttonText: String(d.buttonText),
            url: String(d.url),
          });
        } else if (actionType === 'send_template' && d.templateName) {
          sentBody = `Template: ${String(d.templateName)}`;
          sendResult = await sendTemplateMessage({
            to: params.phoneE164,
            templateName: String(d.templateName),
            languageCode: 'en',
            components: [
              { type: 'body', parameters: [{ type: 'text', text: params.displayName || 'Customer' }] },
            ],
          });
        }

        if (sendResult?.success) {
          await admin.from('messages').insert({
            conversation_id: params.conversationId,
            contact_id: params.contactId,
            wamid: sendResult.wamid ?? null,
            direction: 'outbound',
            source: 'automation',
            message_type: actionType === 'send_template' ? 'template' : 'text',
            body: sentBody,
            template_name: actionType === 'send_template' ? String(d.templateName) : null,
            status: 'accepted',
            automation_execution_id: exec.id,
          });
        }

        await admin.from('automation_execution_steps').insert({
          execution_id: exec.id,
          node_id: node.id,
          node_type: node.type,
          status: 'completed',
        });
      }

      currentNodeId = edges.find((e) => e.source === node.id)?.target;
    }

    await admin
      .from('automation_executions')
      .update({ status: 'completed', completed_at: new Date().toISOString() })
      .eq('id', exec.id);
  }
}
