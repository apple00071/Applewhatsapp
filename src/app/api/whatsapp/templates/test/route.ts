import { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { apiOk, apiError } from '@/lib/api-response';
import { normalizePhoneE164 } from '@/lib/phone';
import { sendTemplateMessage } from '@/lib/whatsapp/client';

const TestTemplateSchema = z.object({
  phone: z.string().min(6),
  templateName: z.string().min(1),
  languageCode: z.string().default('en'),
  sampleVar1: z.string().optional(),
});

export async function POST(request: NextRequest) {
  const auth = await requireApiAuth('templates:write');
  if (!auth.ok) return auth.response;

  const parsed = TestTemplateSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return apiError('Invalid test payload', 400, parsed.error.flatten());

  const phone = normalizePhoneE164(parsed.data.phone);
  if (!phone.valid || !phone.e164) {
    return apiError(phone.error ?? 'Invalid phone number', 400);
  }

  const components = parsed.data.sampleVar1
    ? [{ type: 'body', parameters: [{ type: 'text', text: parsed.data.sampleVar1 }] }]
    : [];

  const res = await sendTemplateMessage({
    to: phone.e164,
    templateName: parsed.data.templateName,
    languageCode: parsed.data.languageCode,
    components,
  });

  if (!res.success) {
    return apiError(res.errorMessage ?? 'Meta API rejected test template', 502);
  }

  return apiOk({ wamid: res.wamid, demo: Boolean(res.demo), to: phone.e164 });
}
