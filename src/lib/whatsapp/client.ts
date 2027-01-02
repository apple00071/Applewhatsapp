import { serverEnv } from '@/lib/env';

export interface MetaSendResult {
  success: boolean;
  wamid?: string;
  demo?: boolean;
  errorCode?: string;
  errorMessage?: string;
  raw?: unknown;
}

function getBaseUrl() {
  return `https://graph.facebook.com/${serverEnv.whatsapp.apiVersion}`;
}

function ensureToken(): string {
  const token = process.env.WHATSAPP_ACCESS_TOKEN || serverEnv.whatsapp.accessToken;
  if (!token) {
    throw new Error('WHATSAPP_ACCESS_TOKEN is not configured on the server.');
  }
  return token;
}

async function metaFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = ensureToken();
  const res = await fetch(`${getBaseUrl()}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
    cache: 'no-store',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = (data as { error?: { message?: string; code?: number; error_subcode?: number } })?.error;
    const message = err?.message ?? `Meta Graph API error (${res.status})`;
    const error = new Error(message) as Error & { code?: string; status?: number; raw?: unknown };
    error.code = err?.code ? String(err.code) : String(res.status);
    error.status = res.status;
    error.raw = data;
    throw error;
  }
  return data as T;
}

export async function sendMetaMessage(payload: Record<string, unknown>): Promise<MetaSendResult> {
  if (serverEnv.app.demoMode) {
    return {
      success: true,
      demo: true,
      wamid: `wamid.demo_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      raw: { demo: true, payload },
    };
  }

  try {
    const data = await metaFetch<{ messages?: { id: string }[] }>(
      `/${serverEnv.whatsapp.phoneNumberId}/messages`,
      {
        method: 'POST',
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          ...payload,
        }),
      }
    );
    return {
      success: true,
      wamid: data.messages?.[0]?.id,
      raw: data,
    };
  } catch (err) {
    const e = err as Error & { code?: string; raw?: unknown };
    return {
      success: false,
      errorCode: e.code ?? 'META_API_ERROR',
      errorMessage: e.message,
      raw: e.raw,
    };
  }
}

export function sendTextMessage(params: { to: string; body: string; replyToWamid?: string }) {
  return sendMetaMessage({
    to: params.to,
    type: 'text',
    text: { preview_url: true, body: params.body },
    ...(params.replyToWamid ? { context: { message_id: params.replyToWamid } } : {}),
  });
}

export function sendReactionMessage(params: { to: string; messageId: string; emoji: string }) {
  return sendMetaMessage({
    to: params.to,
    type: 'reaction',
    reaction: {
      message_id: params.messageId,
      emoji: params.emoji,
    },
  });
}

export function sendTemplateMessage(params: {
  to: string;
  templateName: string;
  languageCode: string;
  components?: unknown[];
}) {
  return sendMetaMessage({
    to: params.to,
    type: 'template',
    template: {
      name: params.templateName,
      language: { code: params.languageCode },
      ...(params.components && params.components.length > 0 ? { components: params.components } : {}),
    },
  });
}

export function sendMediaMessage(params: {
  to: string;
  type: 'image' | 'video' | 'document' | 'audio';
  mediaId?: string;
  link?: string;
  caption?: string;
  filename?: string;
}) {
  const mediaObj: Record<string, string> = {};
  if (params.mediaId) mediaObj.id = params.mediaId;
  else if (params.link) mediaObj.link = params.link;
  if (params.caption && params.type !== 'audio') mediaObj.caption = params.caption;
  if (params.filename && params.type === 'document') mediaObj.filename = params.filename;

  return sendMetaMessage({
    to: params.to,
    type: params.type,
    [params.type]: mediaObj,
  });
}

export function sendInteractiveButtons(params: {
  to: string;
  body: string;
  buttons: { id: string; title: string }[];
}) {
  return sendMetaMessage({
    to: params.to,
    type: 'interactive',
    interactive: {
      type: 'button',
      body: { text: params.body },
      action: {
        buttons: params.buttons.slice(0, 3).map((b) => ({
          type: 'reply',
          reply: { id: b.id, title: b.title.slice(0, 20) },
        })),
      },
    },
  });
}

export function sendInteractiveList(params: {
  to: string;
  body: string;
  buttonText: string;
  rows: { id: string; title: string; description?: string }[];
}) {
  return sendMetaMessage({
    to: params.to,
    type: 'interactive',
    interactive: {
      type: 'list',
      body: { text: params.body },
      action: {
        button: params.buttonText.slice(0, 20),
        sections: [
          {
            title: 'Options',
            rows: params.rows.slice(0, 10).map((r) => ({
              id: r.id,
              title: r.title.slice(0, 24),
              ...(r.description ? { description: r.description.slice(0, 72) } : {}),
            })),
          },
        ],
      },
    },
  });
}

export function sendCtaUrlMessage(params: {
  to: string;
  body: string;
  buttonText: string;
  url: string;
  footer?: string;
}) {
  return sendMetaMessage({
    to: params.to,
    type: 'interactive',
    interactive: {
      type: 'cta_url',
      body: { text: params.body },
      ...(params.footer ? { footer: { text: params.footer } } : {}),
      action: {
        name: 'cta_url',
        parameters: {
          display_text: params.buttonText.slice(0, 20),
          url: params.url,
        },
      },
    },
  });
}

export async function getPhoneNumberDetails() {
  if (serverEnv.app.demoMode) {
    return {
      id: serverEnv.whatsapp.phoneNumberId,
      display_phone_number: '+91 96039 60337',
      verified_name: 'Apple Interiors Hyderabad',
      quality_rating: 'GREEN',
      messaging_limit_tier: 'TIER_250 (Demo)',
      demo: true,
    };
  }
  return metaFetch<Record<string, unknown>>(
    `/${serverEnv.whatsapp.phoneNumberId}?fields=id,display_phone_number,verified_name,quality_rating,messaging_limit_tier,code_verification_status`
  );
}

export async function listMetaTemplates() {
  return metaFetch<{ data: Record<string, unknown>[] }>(
    `/${serverEnv.whatsapp.businessAccountId}/message_templates?limit=200`
  );
}

export async function createMetaTemplate(payload: Record<string, unknown>) {
  return metaFetch<{ id: string; status: string; category: string }>(
    `/${serverEnv.whatsapp.businessAccountId}/message_templates`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function editMetaTemplate(metaTemplateId: string, payload: Record<string, unknown>) {
  return metaFetch<{ success: boolean }>(
    `/${metaTemplateId}`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteMetaTemplate(name: string) {
  return metaFetch<{ success: boolean }>(
    `/${serverEnv.whatsapp.businessAccountId}/message_templates?name=${encodeURIComponent(name)}`,
    { method: 'DELETE' }
  );
}

export async function uploadMediaToMeta(file: Blob, mimeType: string, filename: string) {
  const token = ensureToken();
  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', mimeType);
  form.append('file', file, filename);

  const res = await fetch(`${getBaseUrl()}/${serverEnv.whatsapp.phoneNumberId}/media`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message ?? 'Meta media upload failed');
  }
  return data as { id: string };
}

export async function getMetaMediaMetadata(mediaId: string) {
  return metaFetch<{ id: string; url: string; mime_type: string; sha256: string; file_size: number }>(
    `/${mediaId}`
  );
}

export async function listMetaFlows() {
  return metaFetch<{ data: Record<string, unknown>[] }>(
    `/${serverEnv.whatsapp.businessAccountId}/flows?fields=id,name,status,categories,validation_errors`
  );
}

export async function createMetaFlow(payload: { name: string; categories: string[]; flow_json?: string }) {
  return metaFetch<{ id: string; validation_errors?: unknown[] }>(
    `/${serverEnv.whatsapp.businessAccountId}/flows`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function publishMetaFlow(flowId: string) {
  return metaFetch<{ success: boolean }>(`/${flowId}/publish`, { method: 'POST' });
}

export async function getSubscribedApps() {
  return metaFetch<{ data: Record<string, unknown>[] }>(
    `/${serverEnv.whatsapp.businessAccountId}/subscribed_apps`
  );
}
