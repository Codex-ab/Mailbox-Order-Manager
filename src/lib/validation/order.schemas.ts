import { z } from 'zod';
import {
  MAX_IDEMPOTENCY_KEY_LENGTH,
  MAX_MAILBOX_COUNT,
  MIN_IDEMPOTENCY_KEY_LENGTH,
  MIN_MAILBOX_COUNT,
} from '@/domain/order/order.rules';
import { ORDER_STATUSES, PROVIDERS } from '@/domain/order/order.types';

const DOMAIN_REGEX =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export const createOrderSchema = z.object({
  domain: z
    .string()
    .trim()
    .toLowerCase()
    .max(253, 'Domain must be at most 253 characters')
    .regex(DOMAIN_REGEX, 'Enter a valid domain name (e.g. acme.com)'),
  provider: z.enum(PROVIDERS),
  mailboxCount: z.preprocess(
    (value) =>
      typeof value === 'boolean' ||
      value === null ||
      (typeof value === 'string' && value.trim() === '')
        ? Number.NaN
        : value,
    z.coerce
      .number()
      .int('Mailbox count must be a whole number')
      .min(
        MIN_MAILBOX_COUNT,
        `Mailbox count must be at least ${MIN_MAILBOX_COUNT}`,
      )
      .max(
        MAX_MAILBOX_COUNT,
        `Mailbox count must be at most ${MAX_MAILBOX_COUNT}`,
      ),
  ),
});

export const idempotencyKeySchema = z
  .string({ error: 'Idempotency-Key header is required' })
  .trim()
  .min(
    MIN_IDEMPOTENCY_KEY_LENGTH,
    `Idempotency-Key must be at least ${MIN_IDEMPOTENCY_KEY_LENGTH} characters`,
  )
  .max(
    MAX_IDEMPOTENCY_KEY_LENGTH,
    `Idempotency-Key must be at most ${MAX_IDEMPOTENCY_KEY_LENGTH} characters`,
  );

export const listOrdersQuerySchema = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
  provider: z.enum(PROVIDERS).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const retryOrderSchema = z.object({
  reason: z.string().trim().min(1).max(500).optional(),
});
