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
  sendInteractiveList,
  sendTemplateMessage,
  sendTextMessage,
} from '@/lib/whatsapp/client';
import { crmRequest } from '@/lib/crm/client';
import { getServiceWindowStatus } from '@/lib/whatsapp/window';

interface RunParams {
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
}

async function saveCapturedField(
  admin: ReturnType<typeof createAdminClient>,
  contactId: string,
  captureField: string,
  messageText: string
) {
  const trimmed = messageText.trim();
  if (!trimmed) return;

  if (captureField === 'property_type') {
    await admin.from('contacts').update({ property_type: trimmed }).eq('id', contactId);
  } else if (captureField === 'bhk_or_sqft') {
    await admin.from('contacts').update({ bhk_config: trimmed }).eq('id', contactId);
  } else if (captureField === 'location') {
    await admin.from('contacts').update({ location: trimmed }).eq('id', contactId);
  } else if (captureField === 'location_bhk') {
    const bhkMatch = trimmed.match(/\b(\d+\s*bhk|duplex|penthouse|studio)\b/i);
    const bhk = bhkMatch ? bhkMatch[0].toUpperCase().replace(/\s+/g, '') : null;
    const loc = bhkMatch ? trimmed.replace(bhkMatch[0], '').replace(/^[\s,/-]+|[\s,/-]+$/g, '') : trimmed;
    await admin
      .from('contacts')
      .update({
        location: loc || trimmed,
        ...(bhk ? { bhk_config: bhk } : {}),
      })
      .eq('id', contactId);
  } else if (captureField === 'budget') {
    await admin.from('contacts').update({ budget_range: trimmed }).eq('id', contactId);
  } else if (captureField === 'timeline') {
    await admin
      .from('contacts')
      .update({
        interior_requirements: `Expected Start: ${trimmed}`,
        lead_status: 'qualified',
      })
      .eq('id', contactId);
  } else if (captureField === 'budget_timeline') {
    await admin
      .from('contacts')
      .update({
        budget_range: trimmed,
        interior_requirements: trimmed,
        lead_status: 'qualified',
      })
      .eq('id', contactId);
  } else if (captureField === 'floor_plan') {
    if (trimmed.toLowerCase() !== 'skip') {
      const { data: existing } = await admin.from('contacts').select('interior_requirements').eq('id', contactId).single();
      const prev = existing?.interior_requirements ?? '';
      await admin
        .from('contacts')
        .update({ interior_requirements: prev ? `${prev} | Floor Plan: ${trimmed}` : `Floor Plan: ${trimmed}` })
        .eq('id', contactId);
    }
  }
}

async function walkWorkflow(params: {
  admin: ReturnType<typeof createAdminClient>;
  executionId: string;
  startNodeId: string | undefined;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  run: RunParams;
}) {
  const { admin, executionId, nodes, edges, run } = params;
  let currentNodeId = params.startNodeId;
  let steps = 0;

  while (currentNodeId && steps < 25) {
    steps++;
    const node = nodes.find((n) => n.id === currentNodeId);
    if (!node) break;

    const d = (node.data ?? {}) as Record<string, unknown>;

    if (node.type === 'condition') {
      const passed = evaluateCondition(String(d.conditionType ?? ''), d, {
        marketingConsent: run.marketingConsent,
        optOut: run.optOut,
        lastCustomerMessageAt: run.lastCustomerMessageAt,
        messageText: run.messageText,
        hasReplied: true,
      });
      await admin.from('automation_execution_steps').insert({
        execution_id: executionId,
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

      if (flowType === 'wait_for_response') {
        await admin
          .from('automation_executions')
          .update({ status: 'waiting', current_node_id: node.id })
          .eq('id', executionId);
        return;
      }

      const delayMinutes = Number(d.delayMinutes ?? d.timeoutMinutes ?? 60);
      const nextEdge = edges.find((e) => e.source === node.id);

      if (nextEdge?.target && serverEnv.app.triggerSecretKey) {
        try {
          await tasks.trigger('automation-delay-resume', {
            executionId,
            delaySeconds: Math.max(10, delayMinutes * 60),
            nextNodeId: nextEdge.target,
          });
          await admin
            .from('automation_executions')
            .update({ status: 'waiting', current_node_id: nextEdge.target })
            .eq('id', executionId);
        } catch {
          // Non-blocking
        }
      }
      return;
    }

    if (node.type === 'action') {
      const actionType = String(d.actionType ?? '');
      const win = getServiceWindowStatus(run.lastCustomerMessageAt);
      let sendResult: { success: boolean; wamid?: string } | null = null;
      let sentBody = '';

      if (actionType === 'send_text' && win.isOpen && d.body) {
        sentBody = String(d.body);
        sendResult = await sendTextMessage({ to: run.phoneE164, body: sentBody });
      } else if (actionType === 'send_interactive_buttons' && win.isOpen && Array.isArray(d.buttons)) {
        sentBody = String(d.body ?? 'Please select an option:');
        sendResult = await sendInteractiveButtons({
          to: run.phoneE164,
          body: sentBody,
          buttons: (d.buttons as string[]).slice(0, 3).map((title, idx) => ({
            id: `btn_${idx + 1}`,
            title: String(title),
          })),
        });
      } else if (actionType === 'send_interactive_list' && win.isOpen && Array.isArray(d.rows)) {
        sentBody = String(d.body ?? 'Please select an option:');
        sendResult = await sendInteractiveList({
          to: run.phoneE164,
          body: sentBody,
          buttonText: String(d.buttonText ?? 'Select Option'),
          rows: (d.rows as string[]).slice(0, 10).map((title, idx) => ({
            id: `row_${idx + 1}`,
            title: String(title),
          })),
        });
      } else if (actionType === 'send_cta_url' && win.isOpen && d.url && d.buttonText) {
        sentBody = String(d.body ?? 'Visit our website:');
        sendResult = await sendCtaUrlMessage({
          to: run.phoneE164,
          body: sentBody,
          buttonText: String(d.buttonText),
          url: String(d.url),
        });
      } else if (actionType === 'send_template' && d.templateName) {
        sentBody = `Template: ${String(d.templateName)}`;
        sendResult = await sendTemplateMessage({
          to: run.phoneE164,
          templateName: String(d.templateName),
          languageCode: 'en',
          components: [
            { type: 'body', parameters: [{ type: 'text', text: run.displayName || 'Customer' }] },
          ],
        });
      } else if (actionType === 'create_crm_lead') {
        const { data: contact } = await admin.from('contacts').select('*').eq('id', run.contactId).single();
        if (contact && serverEnv.crm.apiKey) {
          const { data: msgRows } = await admin
            .from('messages')
            .select('id')
            .eq('contact_id', run.contactId);
          const msgIds = (msgRows ?? []).map((m) => m.id);
          const attachments: Array<{ name: string; url: string }> = [];

          if (msgIds.length > 0) {
            const { data: atts } = await admin
              .from('message_attachments')
              .select('storage_path, file_name')
              .in('message_id', msgIds)
              .order('created_at', { ascending: false })
              .limit(10);

            for (const att of atts ?? []) {
              if (!att.storage_path) continue;
              const { data: signed } = await admin.storage
                .from('whatsapp-media')
                .createSignedUrl(att.storage_path, 31536000);
              if (signed?.signedUrl) {
                attachments.push({
                  name: att.file_name ?? 'attachment.jpg',
                  url: signed.signedUrl,
                });
              }
            }
          }

          const payload = {
            client_name: contact.display_name,
            phone: contact.phone_e164.replace(/^\+/, ''),
            site_project: [contact.location, contact.bhk_config, contact.property_type].filter(Boolean).join(', ') || undefined,
            assigned_by: 'WhatsApp Automation',
            remarks: contact.interior_requirements || 'Enquiry via WhatsApp',
            ...(attachments[0]
              ? {
                  floor_plan_url: attachments[0].url,
                  floor_plan_name: attachments[0].name,
                  attachments,
                }
              : {}),
          };

          const crmRes = await crmRequest('', {
            method: 'POST',
            body: JSON.stringify(payload),
          });

          const leadId = (crmRes.data as { data?: { id?: string; ref_no?: string } } | undefined)?.data?.id;
          if (crmRes.ok && leadId) {
            await admin
              .from('contacts')
              .update({ crm_lead_id: String(leadId), crm_synced_at: new Date().toISOString() })
              .eq('id', run.contactId);
          }

          await admin.from('integration_events').insert({
            direction: 'outbound',
            entity_type: 'lead_create',
            entity_id: leadId ? String(leadId) : run.contactId,
            idempotency_key: `crm_auto_${executionId}`,
            status: crmRes.ok ? 'success' : 'failed',
            request_payload: payload,
            response_payload: (crmRes.data as Record<string, unknown>) ?? null,
            error_message: crmRes.error ?? null,
          });
        }
      } else if (actionType === 'assign_conversation') {
        const { data: execUsers } = await admin
          .from('user_roles')
          .select('user_id')
          .eq('role', 'SALES_EXECUTIVE')
          .limit(1);
        const assignee = execUsers?.[0]?.user_id;
        if (assignee) {
          await admin.from('conversations').update({ assigned_to: assignee }).eq('id', run.conversationId);
        }
      }

      if (sendResult?.success) {
        const now = new Date().toISOString();
        await admin.from('messages').insert({
          conversation_id: run.conversationId,
          contact_id: run.contactId,
          wamid: sendResult.wamid ?? null,
          direction: 'outbound',
          source: 'automation',
          message_type: actionType === 'send_template' ? 'template' : 'text',
          body: sentBody,
          template_name: actionType === 'send_template' ? String(d.templateName) : null,
          status: 'accepted',
          automation_execution_id: executionId,
        });
        await admin
          .from('conversations')
          .update({ last_message_at: now, last_message_preview: sentBody.slice(0, 140) })
          .eq('id', run.conversationId);
      }

      await admin.from('automation_execution_steps').insert({
        execution_id: executionId,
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
    .eq('id', executionId);
}

export async function runInboundAutomations(params: RunParams) {
  if (params.optOut) return;

  const admin = createAdminClient();
  const { data: conv } = await admin
    .from('conversations')
    .select('automation_paused')
    .eq('id', params.conversationId)
    .single();

  if (conv?.automation_paused) return;

  // 1. Resume any waiting conversational intake execution for this conversation
  const { data: waitingExec } = await admin
    .from('automation_executions')
    .select('*, automations(nodes, edges)')
    .eq('conversation_id', params.conversationId)
    .eq('status', 'waiting')
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (waitingExec && waitingExec.current_node_id) {
    const autoRel = (Array.isArray(waitingExec.automations)
      ? waitingExec.automations[0]
      : waitingExec.automations) as { nodes?: WorkflowNode[]; edges?: WorkflowEdge[] } | null;
    const nodes = autoRel?.nodes ?? [];
    const edges = autoRel?.edges ?? [];
    const waitNode = nodes.find((n) => n.id === waitingExec.current_node_id);
    const captureField = String((waitNode?.data as Record<string, unknown> | undefined)?.captureField ?? '');

    if (captureField) {
      await saveCapturedField(admin, params.contactId, captureField, params.messageText);
    }

    await admin.from('automation_execution_steps').insert({
      execution_id: waitingExec.id,
      node_id: waitingExec.current_node_id,
      node_type: 'flow_control',
      status: 'completed',
      input_data: { reply: params.messageText, captureField },
    });

    await admin
      .from('automation_executions')
      .update({ status: 'running' })
      .eq('id', waitingExec.id);

    const nextEdge = edges.find((e) => e.source === waitingExec.current_node_id);
    await walkWorkflow({
      admin,
      executionId: waitingExec.id,
      startNodeId: nextEdge?.target,
      nodes,
      edges,
      run: params,
    });
    return;
  }

  // 2. Otherwise, start matching active automations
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

    const firstEdge = edges.find((e) => e.source === triggerNode.id);
    await walkWorkflow({
      admin,
      executionId: exec.id,
      startNodeId: firstEdge?.target,
      nodes,
      edges,
      run: params,
    });
  }
}
