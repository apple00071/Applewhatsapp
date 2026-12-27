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
import { Save, Play, Rocket, Plus } from 'lucide-react';
import { Button, Card } from '@/components/ui/primitives';

export default function AutomationBuilderPage() {
  const { id } = useParams<{ id: string }>();
  const [name, setName] = useState('Workflow Builder');
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch(`/api/automations?id=${id}`)
      .then((r) => r.json())
      .then((json) => {
        if (json.ok && json.data?.automation) {
          setName(json.data.automation.name);
          setNodes(json.data.automation.nodes ?? []);
          setEdges(json.data.automation.edges ?? []);
        }
      });
  }, [id, setNodes, setEdges]);

  const onConnect = useCallback(
    (params: Connection) => setEdges((eds) => addEdge(params, eds)),
    [setEdges]
  );

  const addNode = (type: 'condition' | 'action' | 'flow_control', label: string) => {
    const newNode: Node = {
      id: `n_${Date.now()}`,
      type: 'default',
      position: { x: 200 + Math.random() * 80, y: 150 + nodes.length * 70 },
      data: { label, nodeKind: type },
    };
    setNodes((nds) => [...nds, newNode]);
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
    toast.success(`Published version ${json.data.version}`);
  };

  const handleTest = async () => {
    const res = await fetch(`/api/automations/${id}/test`, { method: 'POST' });
    const json = await res.json();
    if (!json.ok) return toast.error(json.error);
    toast.success(`Test passed (${json.data.stepsExecuted.length} nodes validated)`);
  };

  return (
    <div className="flex h-[calc(100vh-7rem)] flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">{name}</h1>
          <p className="text-xs text-[var(--muted-foreground)]">Drag nodes, connect edges, validate & publish</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => addNode('condition', 'Condition: Check Opt-In')}>
            <Plus className="h-3.5 w-3.5" /> Condition
          </Button>
          <Button size="sm" variant="outline" onClick={() => addNode('action', 'Action: Send Template')}>
            <Plus className="h-3.5 w-3.5" /> Action
          </Button>
          <Button size="sm" variant="outline" onClick={() => addNode('flow_control', 'Delay: 24 Hours')}>
            <Plus className="h-3.5 w-3.5" /> Delay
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

      <Card className="flex-1 overflow-hidden">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          fitView
        >
          <Background />
          <Controls />
        </ReactFlow>
      </Card>
    </div>
  );
}
