import { NextRequest } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { apiOk, apiError } from '@/lib/api-response';
import { createAdminClient } from '@/lib/supabase/admin';
import { listMetaFlows, createMetaFlow, publishMetaFlow } from '@/lib/whatsapp/client';
import { serverEnv } from '@/lib/env';

export async function GET() {
  const auth = await requireApiAuth('flows:view');
  if (!auth.ok) return auth.response;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from('whatsapp_flows')
    .select('*')
    .order('updated_at', { ascending: false });

  if (error) return apiError(error.message, 500);
  return apiOk(data ?? []);
}

export async function POST(request: NextRequest) {
  const auth = await requireApiAuth('flows:write');
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => ({}))) as {
    action?: 'sync' | 'create' | 'publish';
    name?: string;
    categories?: string[];
    flowJson?: Record<string, unknown>;
    flowId?: string;
    metaFlowId?: string;
  };

  const admin = createAdminClient();

  if (body.action === 'sync') {
    if (serverEnv.app.demoMode || !serverEnv.whatsapp.accessToken) {
      return apiOk({ synced: 0, note: 'Configure WHATSAPP_ACCESS_TOKEN to sync Meta Flows.' });
    }
    try {
      const res = await listMetaFlows();
      for (const f of res.data ?? []) {
        await admin.from('whatsapp_flows').upsert(
          {
            meta_flow_id: String(f.id),
            name: String(f.name),
            status: String(f.status ?? 'DRAFT'),
            categories: (f.categories as string[]) ?? [],
            validation_errors: (f.validation_errors as unknown[]) ?? [],
            last_synced_at: new Date().toISOString(),
          },
          { onConflict: 'meta_flow_id' }
        );
      }
      return apiOk({ synced: (res.data ?? []).length });
    } catch (err) {
      return apiError(err instanceof Error ? err.message : 'Flows API requires additional Meta permissions', 502);
    }
  }

  if (body.action === 'create') {
    if (!body.name) return apiError('Flow name is required', 400);
    let metaFlowId: string | null = null;
    if (!serverEnv.app.demoMode && serverEnv.whatsapp.accessToken) {
      try {
        const res = await createMetaFlow({
          name: body.name,
          categories: body.categories ?? ['LEAD_GENERATION'],
        });
        metaFlowId = res.id;
      } catch (err) {
        return apiError(err instanceof Error ? err.message : 'Meta rejected Flow creation', 502);
      }
    }
    const { data, error } = await admin
      .from('whatsapp_flows')
      .insert({
        meta_flow_id: metaFlowId,
        name: body.name,
        categories: body.categories ?? ['LEAD_GENERATION'],
        flow_json: body.flowJson ?? { version: '6.0', screens: [] },
        status: 'DRAFT',
        created_by: auth.ctx.userId,
      })
      .select('*')
      .single();
    if (error) return apiError(error.message, 500);
    return apiOk(data, 201);
  }

  if (body.action === 'publish' && body.flowId && body.metaFlowId) {
    try {
      await publishMetaFlow(body.metaFlowId);
      await admin.from('whatsapp_flows').update({ status: 'PUBLISHED' }).eq('id', body.flowId);
      return apiOk({ published: true });
    } catch (err) {
      return apiError(err instanceof Error ? err.message : 'Flow publish failed', 502);
    }
  }

  return apiError('Unsupported flow action', 400);
}
