import { InvalidOrderRuleError } from './order.errors';

export const MIN_MAILBOX_COUNT = 1;
export const MAX_MAILBOX_COUNT = 50;
export const MIN_IDEMPOTENCY_KEY_LENGTH = 8;
export const MAX_IDEMPOTENCY_KEY_LENGTH = 128;

export function normalizeDomain(domain: string): string {
  return domain.trim().toLowerCase();
}

export function normalizeIdempotencyKey(key: string): string {
  const normalized = key.trim();
  if (
    normalized.length < MIN_IDEMPOTENCY_KEY_LENGTH ||
    normalized.length > MAX_IDEMPOTENCY_KEY_LENGTH
  ) {
    throw new InvalidOrderRuleError(
      `Idempotency key must be between ${MIN_IDEMPOTENCY_KEY_LENGTH} and ${MAX_IDEMPOTENCY_KEY_LENGTH} characters`,
    );
  }
  return normalized;
}

export function assertValidMailboxCount(mailboxCount: number): void {
  if (
    !Number.isInteger(mailboxCount) ||
    mailboxCount < MIN_MAILBOX_COUNT ||
    mailboxCount > MAX_MAILBOX_COUNT
  ) {
    throw new InvalidOrderRuleError(
      `Mailbox count must be an integer between ${MIN_MAILBOX_COUNT} and ${MAX_MAILBOX_COUNT}`,
    );
  }
}
