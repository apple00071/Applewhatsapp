import { requireApiAuth } from '@/lib/auth';
import { apiOk, apiError } from '@/lib/api-response';
import { serverEnv } from '@/lib/env';
import { getPhoneNumberDetails, getSubscribedApps } from '@/lib/whatsapp/client';
import { createAdminClient } from '@/lib/supabase/admin';

export async function GET() {
  const auth = await requireApiAuth('settings:view');
  if (!auth.ok) return auth.response;

  try {
    const admin = createAdminClient();
    const { data: lastWebhook } = await admin
      .from('webhook_events')
      .select('received_at, status, event_type')
      .eq('source', 'meta_whatsapp')
      .order('received_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    let phoneDetails: Record<string, unknown> | null = null;
    let subscribedApps: Record<string, unknown>[] = [];
    let apiErrorMsg: string | null = null;

    if (serverEnv.whatsapp.accessToken || serverEnv.app.demoMode) {
      try {
        phoneDetails = await getPhoneNumberDetails();
        if (!serverEnv.app.demoMode) {
          const apps = await getSubscribedApps();
          subscribedApps = apps.data ?? [];
        }
      } catch (err) {
        apiErrorMsg = err instanceof Error ? err.message : 'Connection check failed';
      }
    } else {
      apiErrorMsg = 'WHATSAPP_ACCESS_TOKEN not configured';
    }

    return apiOk({
      configured: Boolean(serverEnv.whatsapp.accessToken),
      demoMode: serverEnv.app.demoMode,
      phoneNumberId: serverEnv.whatsapp.phoneNumberId,
      businessAccountId: serverEnv.whatsapp.businessAccountId,
      appId: serverEnv.whatsapp.appId,
      apiVersion: serverEnv.whatsapp.apiVersion,
      phoneDetails,
      subscribedApps,
      coexistenceFieldsSupported: ['smb_message_echoes', 'smb_app_state_sync', 'history'],
      lastWebhook,
      apiError: apiErrorMsg,
    });
  } catch (err) {
    return apiError(err instanceof Error ? err.message : 'Failed to load connection', 500);
  }
}
