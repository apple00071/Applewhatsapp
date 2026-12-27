import { createAdminClient } from '@/lib/supabase/admin';

const SENSITIVE_KEYS = new Set([
  'token',
  'access_token',
  'accesstoken',
  'secret',
  'app_secret',
  'password',
  'apikey',
  'api_key',
  'authorization',
  'service_role_key',
]);

export function redactObject(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.has(k.toLowerCase())) {
      out[k] = '[REDACTED]';
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = redactObject(v as Record<string, unknown>);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export async function recordAuditLog(params: {
  actorId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
}) {
  try {
    const admin = createAdminClient();
    await admin.from('audit_logs').insert({
      actor_id: params.actorId ?? null,
      action: params.action,
      resource_type: params.resourceType,
      resource_id: params.resourceId ?? null,
      metadata: params.metadata ? redactObject(params.metadata) : {},
      ip_address: params.ipAddress ?? null,
    });
  } catch {
    // Non-blocking audit write
  }
}
