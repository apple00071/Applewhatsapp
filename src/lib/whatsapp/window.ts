const WINDOW_MS = 24 * 60 * 60 * 1000;

export interface ServiceWindowStatus {
  isOpen: boolean;
  expiresAt: Date | null;
  remainingMs: number;
  remainingLabel: string;
}

/**
 * Computes official WhatsApp 24-hour customer service window status
 * based on the timestamp of the last incoming customer message.
 * Sending an approved template does NOT reopen this window.
 */
export function getServiceWindowStatus(
  lastCustomerMessageAt: string | Date | null | undefined,
  now: Date = new Date()
): ServiceWindowStatus {
  if (!lastCustomerMessageAt) {
    return {
      isOpen: false,
      expiresAt: null,
      remainingMs: 0,
      remainingLabel: 'Window closed — send an approved template',
    };
  }

  const lastAt = typeof lastCustomerMessageAt === 'string'
    ? new Date(lastCustomerMessageAt)
    : lastCustomerMessageAt;

  if (Number.isNaN(lastAt.getTime())) {
    return {
      isOpen: false,
      expiresAt: null,
      remainingMs: 0,
      remainingLabel: 'Window closed',
    };
  }

  const expiresAt = new Date(lastAt.getTime() + WINDOW_MS);
  const remainingMs = expiresAt.getTime() - now.getTime();

  if (remainingMs <= 0) {
    return {
      isOpen: false,
      expiresAt,
      remainingMs: 0,
      remainingLabel: '24h window expired — template required',
    };
  }

  const hours = Math.floor(remainingMs / (60 * 60 * 1000));
  const minutes = Math.floor((remainingMs % (60 * 60 * 1000)) / (60 * 1000));

  return {
    isOpen: true,
    expiresAt,
    remainingMs,
    remainingLabel: `${hours}h ${minutes}m remaining`,
  };
}
