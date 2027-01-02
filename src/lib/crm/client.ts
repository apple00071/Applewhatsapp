import { serverEnv } from '@/lib/env';

export interface CrmRequestResult {
  ok: boolean;
  status: number;
  data?: unknown;
  error?: string;
}

export async function crmRequest(
  path: string,
  init: RequestInit = {}
): Promise<CrmRequestResult> {
  if (!serverEnv.crm.apiKey) {
    return {
      ok: false,
      status: 400,
      error: 'CRM_API_KEY is not configured on the server.',
    };
  }

  const baseUrl = serverEnv.crm.baseUrl.replace(/\/$/, '');
  const suffix = !path ? '' : path.startsWith('/') || path.startsWith('?') ? path : `/${path}`;
  const url = `${baseUrl}/api/integrations/crm${suffix}`;

  try {
    const res = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': serverEnv.crm.apiKey,
        Authorization: `Bearer ${serverEnv.crm.apiKey}`,
        'x-integration-source': 'whatsapp-manager',
        ...(init.headers ?? {}),
      },
      cache: 'no-store',
    });

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        data,
        error: (data as { error?: string; message?: string } | null)?.error ?? `CRM HTTP ${res.status}`,
      };
    }

    return { ok: true, status: res.status, data };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      error: err instanceof Error ? err.message : 'CRM connection failed',
    };
  }
}
