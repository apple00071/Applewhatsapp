import crypto from 'crypto';

/**
 * Validates Meta X-Hub-Signature-256 against the raw request body using WHATSAPP_APP_SECRET.
 */
export function verifyMetaWebhookSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  appSecret: string
): boolean {
  if (!signatureHeader || !appSecret) return false;
  const expectedPrefix = 'sha256=';
  if (!signatureHeader.startsWith(expectedPrefix)) return false;

  const providedHex = signatureHeader.slice(expectedPrefix.length);
  const computedHex = crypto
    .createHmac('sha256', appSecret)
    .update(rawBody, 'utf8')
    .digest('hex');

  const providedBuf = Buffer.from(providedHex, 'hex');
  const computedBuf = Buffer.from(computedHex, 'hex');

  if (providedBuf.length !== computedBuf.length || providedBuf.length === 0) {
    return false;
  }

  return crypto.timingSafeEqual(providedBuf, computedBuf);
}

const STATUS_RANK: Record<string, number> = {
  queued: 0,
  submitted: 1,
  accepted: 2,
  sent: 3,
  delivered: 4,
  read: 5,
};

/**
 * Prevents out-of-order Meta webhook events from downgrading a message status
 * (e.g., never downgrade 'read' -> 'delivered' or 'delivered' -> 'sent').
 */
export function shouldUpdateMessageStatus(currentStatus: string, incomingStatus: string): boolean {
  if (currentStatus === incomingStatus) return false;
  if (incomingStatus === 'failed') {
    return currentStatus !== 'delivered' && currentStatus !== 'read';
  }
  const currentRank = STATUS_RANK[currentStatus] ?? -1;
  const incomingRank = STATUS_RANK[incomingStatus] ?? -1;
  return incomingRank > currentRank;
}

const DEFAULT_OPT_OUT_KEYWORDS = ['STOP', 'UNSUBSCRIBE', 'CANCEL', 'OPTOUT', 'OPT OUT'];

export function detectOptOutKeyword(
  text: string | null | undefined,
  customKeywords: string[] = DEFAULT_OPT_OUT_KEYWORDS
): string | null {
  if (!text) return null;
  const normalized = text.trim().toUpperCase();
  const list = customKeywords.length > 0 ? customKeywords : DEFAULT_OPT_OUT_KEYWORDS;
  for (const kw of list) {
    if (normalized === kw.trim().toUpperCase()) {
      return kw.trim().toUpperCase();
    }
  }
  return null;
}
