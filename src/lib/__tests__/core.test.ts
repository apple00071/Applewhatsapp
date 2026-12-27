import crypto from 'crypto';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { hasPermission } from '@/lib/rbac';
import { normalizePhoneE164 } from '@/lib/phone';
import { getServiceWindowStatus } from '@/lib/whatsapp/window';
import {
  verifyMetaWebhookSignature,
  shouldUpdateMessageStatus,
  detectOptOutKeyword,
} from '@/lib/whatsapp/webhook';
import { classifyMetaError } from '@/lib/campaigns/dispatch';
import { validateWorkflowGraph, evaluateCondition } from '@/lib/automations/engine';
import { redactSecret } from '@/lib/utils';
import { redactObject } from '@/lib/audit';
import { sendTextMessage } from '@/lib/whatsapp/client';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('RBAC permissions', () => {
  it('enforces role boundaries accurately', () => {
    expect(hasPermission('SUPER_ADMIN', 'settings:manage')).toBe(true);
    expect(hasPermission('MANAGER', 'settings:manage')).toBe(false);
    expect(hasPermission('SALES_EXECUTIVE', 'inbox:reply')).toBe(true);
    expect(hasPermission('SALES_EXECUTIVE', 'campaigns:write')).toBe(false);
    expect(hasPermission('CAMPAIGN_MANAGER', 'campaigns:write')).toBe(true);
    expect(hasPermission('VIEWER', 'analytics:view')).toBe(true);
    expect(hasPermission('VIEWER', 'inbox:reply')).toBe(false);
  });
});

describe('E.164 phone normalization', () => {
  it('normalizes 10-digit Indian numbers to +91', () => {
    expect(normalizePhoneE164('96039 60337')).toEqual({ valid: true, e164: '+919603960337' });
    expect(normalizePhoneE164('09603960337')).toEqual({ valid: true, e164: '+919603960337' });
    expect(normalizePhoneE164('919603960337')).toEqual({ valid: true, e164: '+919603960337' });
  });

  it('preserves valid international E.164 numbers and rejects invalid ones', () => {
    expect(normalizePhoneE164('+14155552671')).toEqual({ valid: true, e164: '+14155552671' });
    expect(normalizePhoneE164('12345').valid).toBe(false);
    expect(normalizePhoneE164('').valid).toBe(false);
  });
});

describe('WhatsApp 24-hour customer service window', () => {
  it('is open within 24 hours and closed after 24 hours', () => {
    const now = new Date('2026-12-27T10:00:00Z');
    const twoHoursAgo = new Date('2026-12-27T08:00:00Z');
    const twentyFiveHoursAgo = new Date('2026-12-26T09:00:00Z');

    expect(getServiceWindowStatus(twoHoursAgo, now).isOpen).toBe(true);
    expect(getServiceWindowStatus(twentyFiveHoursAgo, now).isOpen).toBe(false);
    expect(getServiceWindowStatus(null, now).isOpen).toBe(false);
  });
});

describe('Meta Webhook verification, out-of-order statuses & opt-out', () => {
  it('validates X-Hub-Signature-256 correctly', () => {
    const secret = 'test_app_secret';
    const body = JSON.stringify({ object: 'whatsapp_business_account' });
    const sig = 'sha256=' + crypto.createHmac('sha256', secret).update(body, 'utf8').digest('hex');

    expect(verifyMetaWebhookSignature(body, sig, secret)).toBe(true);
    expect(verifyMetaWebhookSignature(body, 'sha256=deadbeef', secret)).toBe(false);
    expect(verifyMetaWebhookSignature(body, null, secret)).toBe(false);
  });

  it('never downgrades delivered or read statuses', () => {
    expect(shouldUpdateMessageStatus('sent', 'delivered')).toBe(true);
    expect(shouldUpdateMessageStatus('delivered', 'read')).toBe(true);
    expect(shouldUpdateMessageStatus('read', 'delivered')).toBe(false);
    expect(shouldUpdateMessageStatus('delivered', 'sent')).toBe(false);
    expect(shouldUpdateMessageStatus('delivered', 'failed')).toBe(false);
    expect(shouldUpdateMessageStatus('accepted', 'failed')).toBe(true);
  });

  it('detects opt-out keywords', () => {
    expect(detectOptOutKeyword('STOP')).toBe('STOP');
    expect(detectOptOutKeyword('  unsubscribe ')).toBe('UNSUBSCRIBE');
    expect(detectOptOutKeyword('Please send brochure')).toBeNull();
  });
});

describe('Campaign error classification & Automation engine', () => {
  it('classifies permanent, critical, and transient Meta error codes', () => {
    expect(classifyMetaError('131026')).toBe('permanent');
    expect(classifyMetaError('131042')).toBe('critical');
    expect(classifyMetaError('131056')).toBe('transient');
  });

  it('detects missing triggers and cycles in workflow graphs', () => {
    const valid = validateWorkflowGraph(
      [
        { id: 'n1', type: 'trigger', position: { x: 0, y: 0 }, data: {} },
        { id: 'n2', type: 'action', position: { x: 0, y: 100 }, data: {} },
      ],
      [{ id: 'e1', source: 'n1', target: 'n2' }]
    );
    expect(valid.valid).toBe(true);

    const cyclic = validateWorkflowGraph(
      [
        { id: 'n1', type: 'trigger', position: { x: 0, y: 0 }, data: {} },
        { id: 'n2', type: 'action', position: { x: 0, y: 100 }, data: {} },
      ],
      [
        { id: 'e1', source: 'n1', target: 'n2' },
        { id: 'e2', source: 'n2', target: 'n1' },
      ]
    );
    expect(cyclic.valid).toBe(false);
  });

  it('evaluates automation conditions accurately', () => {
    expect(
      evaluateCondition('customer_opted_in', {}, { marketingConsent: true, optOut: false })
    ).toBe(true);
    expect(
      evaluateCondition('customer_opted_in', {}, { marketingConsent: true, optOut: true })
    ).toBe(false);
  });
});

describe('Credential redaction & mocked Meta API', () => {
  it('redacts secrets in strings and audit metadata', () => {
    expect(redactSecret('EAAGm0PX4ZCpsBA1234')).toBe('EAAG••••1234');
    expect(redactObject({ access_token: 'secret123', name: 'Apple' })).toEqual({
      access_token: '[REDACTED]',
      name: 'Apple',
    });
  });

  it('sends via mocked fetch without hitting real Meta servers', async () => {
    process.env.WHATSAPP_ACCESS_TOKEN = 'test_token';
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ messages: [{ id: 'wamid.mock_123' }] }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await sendTextMessage({ to: '+919603960337', body: 'Hello test' });
    expect(res.success).toBe(true);
    expect(res.wamid).toBe('wamid.mock_123');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
