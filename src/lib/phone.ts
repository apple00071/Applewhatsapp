export interface PhoneNormalizationResult {
  valid: boolean;
  e164: string | null;
  error?: string;
}

const E164_REGEX = /^\+[1-9]\d{6,14}$/;
const INDIA_10_DIGIT_REGEX = /^[6-9]\d{9}$/;

/**
 * Normalizes a phone number to E.164 format.
 * Defaults to Indian country code (+91) only for 10-digit Indian mobile numbers (starting 6-9)
 * or 11-digit numbers starting with 0 followed by 6-9.
 */
export function normalizePhoneE164(raw: string | null | undefined): PhoneNormalizationResult {
  if (!raw || typeof raw !== 'string') {
    return { valid: false, e164: null, error: 'Phone number is required' };
  }

  let cleaned = raw.trim().replace(/[\s\-().]/g, '');
  if (cleaned.startsWith('00')) {
    cleaned = '+' + cleaned.slice(2);
  }

  if (cleaned.startsWith('+')) {
    if (E164_REGEX.test(cleaned)) {
      return { valid: true, e164: cleaned };
    }
    return { valid: false, e164: null, error: 'Invalid international E.164 phone number' };
  }

  // Strip leading single zero for Indian domestic format (e.g., 09603960337)
  if (cleaned.length === 11 && cleaned.startsWith('0') && INDIA_10_DIGIT_REGEX.test(cleaned.slice(1))) {
    return { valid: true, e164: `+91${cleaned.slice(1)}` };
  }

  // 10-digit Indian mobile number
  if (INDIA_10_DIGIT_REGEX.test(cleaned)) {
    return { valid: true, e164: `+91${cleaned}` };
  }

  // 12-digit starting with 91
  if (cleaned.length === 12 && cleaned.startsWith('91') && INDIA_10_DIGIT_REGEX.test(cleaned.slice(2))) {
    return { valid: true, e164: `+${cleaned}` };
  }

  return { valid: false, e164: null, error: 'Unable to normalize to valid E.164 format' };
}
