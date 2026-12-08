import { z } from 'zod';
import {
  MAX_MAILBOX_COUNT,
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
  mailboxCount: z.coerce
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
});

export const idempotencyKeySchema = z
  .string({ error: 'Idempotency-Key header is required' })
  .trim()
  .min(8, 'Idempotency-Key must be at least 8 characters')
  .max(128, 'Idempotency-Key must be at most 128 characters');

export const listOrdersQuerySchema = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
  provider: z.enum(PROVIDERS).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const retryOrderSchema = z.object({
  reason: z.string().trim().min(1).max(500).optional(),
});
