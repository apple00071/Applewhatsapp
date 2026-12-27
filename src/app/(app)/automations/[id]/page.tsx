'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  ReactFlow,
  Background,
  Controls,
  addEdge,
  useNodesState,
  useEdgesState,
  type Connection,
  type Node,
  type Edge,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { toast } from 'sonner';
import { Save, Play, Rocket, Plus, Trash2, X, History } from 'lucide-react';
import { formatDateTimeIST } from '@/lib/utils';
import { Badge, Button, Card, Input, Select, Textarea } from '@/components/ui/primitives';

export default function AutomationBuilderPage() {
  const { id } = useParams<{ id: string }>();
  const [name, setName] = useState('Workflow Builder');
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [executions, setExecutions] = useState<Array<{ id: string; status: string; started_at: string; error_message: string | null }>>([]);
  const [showLogs, setShowLogs] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch(`/api/automations?id=${id}`)
      .then((r) => r.json())
      .then((json) => {
        if (json.ok && json.data?.automation) {
          setName(json.data.automation.name);
          setNodes(json.data.automation.nodes ?? []);
          setEdges(json.data.automation.edges ?? []);
          setExecutions(json.data.executions ?? []);
        }
      });
  }, [id, setNodes, setEdges]);

  const onConnect = useCallback(
    (params: Connection) => setEdges((eds) => addEdge(params, eds)),
    [setEdges]
  );

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) ?? null;

  const updateSelectedData = (patch: Record<string, unknown>) => {
    if (!selectedNodeId) return;
    setNodes((nds) =>
      nds.map((n) =>
        n.id === selectedNodeId ? { ...n, data: { ...n.data, ...patch } } : n
      )
    );
  };

  const deleteSelectedNode = () => {
    if (!selectedNodeId) return;
    setNodes((nds) => nds.filter((n) => n.id !== selectedNodeId));
    setEdges((eds) => eds.filter((e) => e.source !== selectedNodeId && e.target !== selectedNodeId));
    setSelectedNodeId(null);
  };

  const addNode = (type: 'condition' | 'action' | 'flow_control', label: string) => {
    const newId = `n_${Date.now()}`;
    const defaultData: Record<string, unknown> =
      type === 'condition'
        ? { label, conditionType: 'customer_opted_in' }
        : type === 'action'
          ? { label, actionType: 'send_text', body: '' }
          : { label, flowType: 'delay', delayMinutes: 60 };

    const newNode: Node = {
      id: newId,
      type,
      position: { x: 200 + Math.random() * 80, y: 120 + nodes.length * 70 },
      data: defaultData,
    };
    setNodes((nds) => [...nds, newNode]);
    setSelectedNodeId(newId);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/automations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, nodes, edges }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      toast.success('Workflow draft saved');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    await handleSave();
    const res = await fetch(`/api/automations/${id}/publish`, { method: 'POST' });
    const json = await res.json();
    if (!json.ok) return toast.error(json.error);
    toast.success(`Published version ${json.data.version} & activated`);
  };

  const handleTest = async () => {
    const res = await fetch(`/api/automations/${id}/test`, { method: 'POST' });
    const json = await res.json();
    if (!json.ok) return toast.error(json.error);
    toast.success(`Test passed (${json.data.stepsExecuted.length} nodes validated)`);
  };

  const d = (selectedNode?.data ?? {}) as Record<string, unknown>;

  return (
    <div className="flex h-[calc(100vh-7rem)] flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">{name}</h1>
          <p className="text-xs text-[var(--muted-foreground)]">
            Click any node to configure its message, condition, or delay • Drag handles to connect
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => addNode('condition', 'Condition: Check Opt-In')}>
            <Plus className="h-3.5 w-3.5" /> Condition
          </Button>
          <Button size="sm" variant="outline" onClick={() => addNode('action', 'Action: Send Message')}>
            <Plus className="h-3.5 w-3.5" /> Action
          </Button>
          <Button size="sm" variant="outline" onClick={() => addNode('flow_control', 'Delay: Wait')}>
            <Plus className="h-3.5 w-3.5" /> Delay
          </Button>
          <Button size="sm" variant="outline" onClick={() => setShowLogs((s) => !s)}>
            <History className="h-3.5 w-3.5" /> Logs ({executions.length})
          </Button>
          <Button size="sm" variant="outline" onClick={handleTest}>
            <Play className="h-3.5 w-3.5" /> Test
          </Button>
          <Button size="sm" variant="outline" onClick={handleSave} disabled={saving}>
            <Save className="h-3.5 w-3.5" /> Save Draft
          </Button>
          <Button size="sm" variant="whatsapp" onClick={handlePublish}>
            <Rocket className="h-3.5 w-3.5" /> Publish
          </Button>
        </div>
      </div>

      <div className="flex flex-1 gap-3 overflow-hidden">
        <Card className="flex-1 overflow-hidden">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={(_e, node) => setSelectedNodeId(node.id)}
            onPaneClick={() => setSelectedNodeId(null)}
            fitView
          >
            <Background />
            <Controls />
          </ReactFlow>
        </Card>

        {selectedNode && (
          <Card className="w-80 shrink-0 overflow-y-auto p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
              <span className="font-semibold uppercase tracking-wide">
                Configure {selectedNode.type ?? 'Node'}
              </span>
              <button onClick={() => setSelectedNodeId(null)} className="text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="mb-1 block font-medium">Node Label</label>
              <Input
                value={String(d.label ?? '')}
                onChange={(e) => updateSelectedData({ label: e.target.value })}
              />
            </div>

            {selectedNode.type === 'trigger' && (
              <div>
                <label className="mb-1 block font-medium">Trigger Event</label>
                <Select
                  value={String(d.triggerType ?? 'new_incoming_message')}
                  onChange={(e) => updateSelectedData({ triggerType: e.target.value })}
                >
                  <option value="first_customer_message">First Customer Message</option>
                  <option value="new_incoming_message">New Incoming Message</option>
                  <option value="keyword_received">Keyword Received</option>
                  <option value="button_clicked">Button Clicked</option>
                  <option value="crm_lead_created">CRM Lead Created</option>
                  <option value="appointment_scheduled">Appointment Scheduled</option>
                  <option value="external_webhook_received">External Webhook Received</option>
                  <option value="scheduled_datetime">Scheduled Date & Time</option>
                </Select>
              </div>
            )}

            {selectedNode.type === 'condition' && (
              <div className="space-y-2">
                <label className="block font-medium">Condition Type</label>
                <Select
                  value={String(d.conditionType ?? 'customer_opted_in')}
                  onChange={(e) => updateSelectedData({ conditionType: e.target.value })}
                >
                  <option value="customer_opted_in">Customer Opted In</option>
                  <option value="service_window_active">24h Service Window Active</option>
                  <option value="business_hours">Within Business Hours</option>
                  <option value="customer_replied">Customer Replied</option>
                  <option value="contact_has_tag">Contact Has Tag</option>
                  <option value="message_contains_keyword">Message Contains Keyword</option>
                  <option value="crm_lead_status">CRM Lead Status</option>
                </Select>
                {d.conditionType === 'message_contains_keyword' && (
                  <Input
                    placeholder="Keyword (e.g., quotation)"
                    value={String(d.keyword ?? '')}
                    onChange={(e) => updateSelectedData({ keyword: e.target.value })}
                  />
                )}
                {d.conditionType === 'contact_has_tag' && (
                  <Input
                    placeholder="Tag name"
                    value={String(d.tag ?? '')}
                    onChange={(e) => updateSelectedData({ tag: e.target.value })}
                  />
                )}
              </div>
            )}

            {selectedNode.type === 'action' && (
              <div className="space-y-2">
                <label className="block font-medium">Action Type</label>
                <Select
                  value={String(d.actionType ?? 'send_text')}
                  onChange={(e) => updateSelectedData({ actionType: e.target.value })}
                >
                  <option value="send_text">Send Text Message</option>
                  <option value="send_template">Send Approved Template</option>
                  <option value="send_interactive_buttons">Send Interactive Buttons</option>
                  <option value="send_cta_url">Send Website Link Button (CTA URL)</option>
                  <option value="assign_conversation">Assign Conversation</option>
                  <option value="create_crm_lead">Create CRM Lead</option>
                  <option value="add_tag">Add Contact Tag</option>
                  <option value="notify_employee">Notify Employee</option>
                </Select>

                {(d.actionType === 'send_text' ||
                  d.actionType === 'send_interactive_buttons' ||
                  d.actionType === 'send_cta_url') && (
                  <div>
                    <label className="mb-1 block font-medium">Message Body</label>
                    <Textarea
                      value={String(d.body ?? '')}
                      onChange={(e) => updateSelectedData({ body: e.target.value })}
                      placeholder="Type message text..."
                    />
                  </div>
                )}

                {d.actionType === 'send_cta_url' && (
                  <div className="space-y-2">
                    <div>
                      <label className="mb-1 block font-medium">Button Label (max 20 chars)</label>
                      <Input
                        maxLength={20}
                        placeholder="Visit Website"
                        value={String(d.buttonText ?? '')}
                        onChange={(e) => updateSelectedData({ buttonText: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-medium">Website URL</label>
                      <Input
                        type="url"
                        placeholder="https://appleinteriors.in"
                        value={String(d.url ?? '')}
                        onChange={(e) => updateSelectedData({ url: e.target.value })}
                      />
                    </div>
                  </div>
                )}

                {d.actionType === 'send_template' && (
                  <div>
                    <label className="mb-1 block font-medium">Template Name</label>
                    <Input
                      value={String(d.templateName ?? 'new_lead_welcome')}
                      onChange={(e) => updateSelectedData({ templateName: e.target.value })}
                    />
                  </div>
                )}

                {d.actionType === 'send_interactive_buttons' && (
                  <div>
                    <label className="mb-1 block font-medium">Buttons (comma-separated, max 3)</label>
                    <Input
                      value={Array.isArray(d.buttons) ? d.buttons.join(', ') : String(d.buttons ?? '')}
                      onChange={(e) =>
                        updateSelectedData({
                          buttons: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean)
                            .slice(0, 3),
                        })
                      }
                    />
                  </div>
                )}
              </div>
            )}

            {selectedNode.type === 'flow_control' && (
              <div className="space-y-2">
                <label className="block font-medium">Flow Control</label>
                <Select
                  value={String(d.flowType ?? 'delay')}
                  onChange={(e) => updateSelectedData({ flowType: e.target.value })}
                >
                  <option value="delay">Delay (Minutes)</option>
                  <option value="wait_for_response">Wait for Customer Response</option>
                  <option value="wait_until">Wait Until Date/Time</option>
                  <option value="end">End Workflow</option>
                </Select>
                {(d.flowType === 'delay' || d.flowType === 'wait_for_response') && (
                  <div>
                    <label className="mb-1 block font-medium">Duration (Minutes)</label>
                    <Input
                      type="number"
                      min={1}
                      value={Number(d.delayMinutes ?? d.timeoutMinutes ?? 60)}
                      onChange={(e) =>
                        updateSelectedData({
                          delayMinutes: Number(e.target.value),
                          timeoutMinutes: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                )}
              </div>
            )}

            <div className="pt-2 border-t border-[var(--border)] flex justify-between">
              <Button size="sm" variant="danger" onClick={deleteSelectedNode}>
                <Trash2 className="h-3.5 w-3.5" /> Delete Node
              </Button>
              <Button size="sm" onClick={handleSave} disabled={saving}>
                <Save className="h-3.5 w-3.5" /> Apply & Save
              </Button>
            </div>
          </Card>
        )}

        {showLogs && !selectedNode && (
          <Card className="w-80 shrink-0 overflow-y-auto p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
              <span className="font-semibold">Execution Logs</span>
              <button onClick={() => setShowLogs(false)}><X className="h-4 w-4" /></button>
            </div>
            {executions.length === 0 ? (
              <p className="text-[var(--muted-foreground)]">No workflow executions recorded yet.</p>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {executions.map((ex) => (
                  <div key={ex.id} className="py-2 space-y-1">
                    <div className="flex items-center justify-between">
                      <Badge variant={ex.status === 'completed' ? 'success' : ex.status === 'failed' ? 'danger' : 'outline'}>
                        {ex.status}
                      </Badge>
                      <span className="text-[11px] text-[var(--muted-foreground)]">{formatDateTimeIST(ex.started_at)}</span>
                    </div>
                    {ex.error_message && <p className="text-red-500">{ex.error_message}</p>}
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}
