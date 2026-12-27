import { requireApiAuth } from '@/lib/auth';
import { apiOk, apiError } from '@/lib/api-response';
import { createAdminClient } from '@/lib/supabase/admin';
import { listMetaTemplates } from '@/lib/whatsapp/client';
import { serverEnv } from '@/lib/env';

export async function POST() {
  const auth = await requireApiAuth('templates:write');
  if (!auth.ok) return auth.response;

  if (serverEnv.app.demoMode) {
    return apiOk({ synced: 0, demo: true, message: 'Demo mode: skipped live Meta sync' });
  }

  if (!serverEnv.whatsapp.accessToken) {
    return apiError('WHATSAPP_ACCESS_TOKEN is not configured', 400);
  }

  try {
    const res = await listMetaTemplates();
    const templates = res.data ?? [];
    const admin = createAdminClient();
    const now = new Date().toISOString();

    for (const tpl of templates) {
      await admin.from('templates').upsert(
        {
          meta_template_id: String(tpl.id ?? ''),
          name: String(tpl.name ?? ''),
          language: String(tpl.language ?? 'en'),
          category: String(tpl.category ?? 'MARKETING'),
          status: String(tpl.status ?? 'PENDING'),
          quality_score: (tpl.quality_score as { score?: string } | undefined)?.score ?? null,
          rejection_reason: tpl.rejected_reason ? String(tpl.rejected_reason) : null,
          components: (tpl.components as unknown[]) ?? [],
          last_synced_at: now,
        },
        { onConflict: 'name,language' }
      );
    }

    return apiOk({ synced: templates.length });
  } catch (err) {
    return apiError(err instanceof Error ? err.message : 'Template sync failed', 502);
  }
}
