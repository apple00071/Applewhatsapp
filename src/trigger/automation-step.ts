import { task, wait } from '@trigger.dev/sdk/v3';
import { createAdminClient } from '@/lib/supabase/admin';
import { sendTemplateMessage, sendTextMessage } from '@/lib/whatsapp/client';
import { getServiceWindowStatus } from '@/lib/whatsapp/window';

export const automationDelayTask = task({
  id: 'automation-delay-resume',
  run: async (payload: {
    executionId: string;
    delaySeconds: number;
    nextNodeId: string;
  }) => {
    if (payload.delaySeconds > 0) {
      await wait.for({ seconds: payload.delaySeconds });
    }

    const admin = createAdminClient();
    const { data: exec } = await admin
      .from('automation_executions')
      .select('*, automations(nodes, edges), contacts(phone_e164, opt_out), conversations(last_customer_message_at, automation_paused)')
      .eq('id', payload.executionId)
      .single();

    if (!exec || exec.status === 'cancelled') {
      return { skipped: true, reason: 'Execution cancelled or missing' };
    }

    const conv = Array.isArray(exec.conversations) ? exec.conversations[0] : exec.conversations;
    const contact = Array.isArray(exec.contacts) ? exec.contacts[0] : exec.contacts;

    if (conv?.automation_paused || contact?.opt_out) {
      await admin
        .from('automation_executions')
        .update({ status: 'cancelled', completed_at: new Date().toISOString() })
        .eq('id', payload.executionId);
      return { skipped: true, reason: 'Paused by agent or opted out' };
    }

    const nodes = (exec.automations?.nodes as Array<Record<string, unknown>>) ?? [];
    const node = nodes.find((n) => n.id === payload.nextNodeId);
    if (!node) {
      await admin
        .from('automation_executions')
        .update({ status: 'completed', completed_at: new Date().toISOString() })
        .eq('id', payload.executionId);
      return { completed: true };
    }

    const data = (node.data as Record<string, unknown>) ?? {};
    if (data.actionType === 'send_text' && contact?.phone_e164) {
      const win = getServiceWindowStatus(conv?.last_customer_message_at);
      if (win.isOpen) {
        await sendTextMessage({ to: contact.phone_e164, body: String(data.body ?? '') });
      }
    } else if (data.actionType === 'send_template' && contact?.phone_e164) {
      await sendTemplateMessage({
        to: contact.phone_e164,
        templateName: String(data.templateName ?? 'new_lead_welcome'),
        languageCode: 'en',
      });
    }

    await admin.from('automation_execution_steps').insert({
      execution_id: payload.executionId,
      node_id: payload.nextNodeId,
      node_type: String(node.type ?? 'action'),
      status: 'completed',
    });

    await admin
      .from('automation_executions')
      .update({ status: 'completed', completed_at: new Date().toISOString() })
      .eq('id', payload.executionId);

    return { completed: true };
  },
});
