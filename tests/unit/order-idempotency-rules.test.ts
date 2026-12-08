import { describe, expect, it } from 'vitest';
import { InvalidOrderRuleError } from '@/domain/order/order.errors';
import { normalizeIdempotencyKey } from '@/domain/order/order.rules';
import { Prisma } from '@/generated/prisma/client';
import { isOrderIdempotencyConflict } from '@/infrastructure/repositories/prisma-order.repository';
import { createOrderSchema } from '@/lib/validation/order.schemas';

describe('Order idempotency rules and validation', () => {
  describe('normalizeIdempotencyKey', () => {
    it('trims surrounding whitespace', () => {
      expect(normalizeIdempotencyKey('  client-key-0001  ')).toBe(
        'client-key-0001',
      );
    });

    it('rejects empty, whitespace-only, too-short, or too-long keys', () => {
      expect(() => normalizeIdempotencyKey('')).toThrow(InvalidOrderRuleError);
      expect(() => normalizeIdempotencyKey('   short   ')).toThrow(
        InvalidOrderRuleError,
      );
      expect(() => normalizeIdempotencyKey('1234567')).toThrow(
        InvalidOrderRuleError,
      );
      expect(() => normalizeIdempotencyKey('x'.repeat(129))).toThrow(
        InvalidOrderRuleError,
      );
    });
  });

  describe('createOrderSchema mailboxCount guard', () => {
    const basePayload = {
      domain: 'acme.com',
      provider: 'GOOGLE',
    };

    it.each([true, false, null, '', '   ', 0, 51, 1.5, 'abc'])(
      'rejects invalid mailboxCount: %s',
      (mailboxCount) => {
        const parsed = createOrderSchema.safeParse({
          ...basePayload,
          mailboxCount,
        });
        expect(parsed.success).toBe(false);
      },
    );

    it.each([
      [1, 1],
      ['5', 5],
      [50, 50],
    ])('accepts valid mailboxCount %s -> %i', (input, expected) => {
      const parsed = createOrderSchema.safeParse({
        ...basePayload,
        mailboxCount: input,
      });
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.mailboxCount).toBe(expected);
      }
    });
  });

  describe('isOrderIdempotencyConflict', () => {
    it('returns true for Prisma meta.target matching customerId + idempotencyKey', () => {
      const errByFields = new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2002',
        clientVersion: '7.10.1',
        meta: { target: ['customerId', 'idempotencyKey'] },
      });
      const errByIndex = new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2002',
        clientVersion: '7.10.1',
        meta: { target: 'Order_customerId_idempotencyKey_key' },
      });

      expect(isOrderIdempotencyConflict(errByFields)).toBe(true);
      expect(isOrderIdempotencyConflict(errByIndex)).toBe(true);
    });

    it('returns true for @prisma/adapter-pg driverAdapterError constraint metadata', () => {
      const adapterErrByIndex = new Prisma.PrismaClientKnownRequestError(
        'dup',
        {
          code: 'P2002',
          clientVersion: '7.10.1',
          meta: {
            modelName: 'Order',
            driverAdapterError: {
              cause: {
                kind: 'UniqueConstraintViolation',
                constraint: { index: 'Order_customerId_idempotencyKey_key' },
              },
            },
          },
        },
      );
      const adapterErrByFields = new Prisma.PrismaClientKnownRequestError(
        'dup',
        {
          code: 'P2002',
          clientVersion: '7.10.1',
          meta: {
            modelName: 'Order',
            driverAdapterError: {
              cause: {
                kind: 'UniqueConstraintViolation',
                constraint: { fields: ['customerId', 'idempotencyKey'] },
              },
            },
          },
        },
      );

      expect(isOrderIdempotencyConflict(adapterErrByIndex)).toBe(true);
      expect(isOrderIdempotencyConflict(adapterErrByFields)).toBe(true);
    });

    it('returns false for unrelated P2002 constraints or non-P2002 errors', () => {
      const unrelatedMailboxP2002 = new Prisma.PrismaClientKnownRequestError(
        'dup',
        {
          code: 'P2002',
          clientVersion: '7.10.1',
          meta: {
            driverAdapterError: {
              cause: {
                kind: 'UniqueConstraintViolation',
                constraint: { index: 'Mailbox_idempotencyKey_key' },
              },
            },
          },
        },
      );
      const unrelatedUserP2002 = new Prisma.PrismaClientKnownRequestError(
        'dup',
        {
          code: 'P2002',
          clientVersion: '7.10.1',
          meta: { target: ['email'] },
        },
      );
      const fkError = new Prisma.PrismaClientKnownRequestError('fk', {
        code: 'P2003',
        clientVersion: '7.10.1',
      });

      expect(isOrderIdempotencyConflict(unrelatedMailboxP2002)).toBe(false);
      expect(isOrderIdempotencyConflict(unrelatedUserP2002)).toBe(false);
      expect(isOrderIdempotencyConflict(fkError)).toBe(false);
      expect(isOrderIdempotencyConflict(new Error('boom'))).toBe(false);
    });
  });
});
