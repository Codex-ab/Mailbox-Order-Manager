import { InvalidOrderRuleError } from './order.errors';

export const MIN_MAILBOX_COUNT = 1;
export const MAX_MAILBOX_COUNT = 50;

export function normalizeDomain(domain: string): string {
  return domain.trim().toLowerCase();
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
