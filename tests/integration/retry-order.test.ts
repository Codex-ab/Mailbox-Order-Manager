import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { RetryOrderService } from '@/application/orders/retry-order.service';
import {
  ConcurrentModificationError,
  InvalidTransitionError,
  OrderNotFoundError,
} from '@/domain/order/order.errors';
import type { PrismaClient } from '@/generated/prisma/client';
import { PrismaOrderRepository } from '@/infrastructure/repositories/prisma-order.repository';
import {
  canRunIntegrationTests,
  createTestPrismaClient,
  resetTestDatabase,
} from './helpers/test-db';

const dbAvailable = await canRunIntegrationTests();

describe.skipIf(!dbAvailable)('Order retry & transitions (integration)', () => {
  let prisma: PrismaClient;
  let schema: string;
  let retryOrderService: RetryOrderService;

  beforeAll(() => {
    const setup = createTestPrismaClient();
    prisma = setup.prisma;
    schema = setup.schema;

    const repo = new PrismaOrderRepository(prisma);
    retryOrderService = new RetryOrderService(repo);
  });

  beforeEach(async () => {
    await resetTestDatabase(prisma, schema);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.$disconnect();
    }
  });

  async function seedActors() {
    const customer = await prisma.user.create({
      data: {
        email: 'customer@example.com',
        name: 'Customer',
        passwordHash: 'hash',
        role: 'CUSTOMER',
      },
    });
    const admin = await prisma.user.create({
      data: {
        email: 'admin@example.com',
        name: 'Admin',
        passwordHash: 'hash',
        role: 'ADMIN',
      },
    });
    return { customer, admin };
  }

  it('transitions FAILED -> PENDING, writes audit log, clears locks, and resets only FAILED mailboxes', async () => {
    const { customer, admin } = await seedActors();

    const order = await prisma.order.create({
      data: {
        customerId: customer.id,
        domain: 'retry.example.com',
        provider: 'GOOGLE',
        mailboxCount: 2,
        status: 'FAILED',
        idempotencyKey: 'retry-key-0001',
        lockedBy: 'worker-1',
        lockedUntil: new Date(),
        lastError: 'Provider timeout',
      },
    });

    await prisma.mailbox.createMany({
      data: [
        {
          orderId: order.id,
          index: 0,
          status: 'ACTIVE',
          externalId: 'goog-0',
          idempotencyKey: `${order.id}:0`,
        },
        {
          orderId: order.id,
          index: 1,
          status: 'FAILED',
          idempotencyKey: `${order.id}:1`,
          lastError: 'Simulated 20% failure',
        },
      ],
    });

    const { order: retried } = await retryOrderService.execute({
      orderId: order.id,
      adminId: admin.id,
      reason: 'Transient provider error',
    });

    expect(retried.status).toBe('PENDING');
    expect(retried.lockedBy).toBeNull();
    expect(retried.lockedUntil).toBeNull();
    expect(retried.lastError).toBeNull();
    expect(retried.mailboxes[0].status).toBe('ACTIVE');
    expect(retried.mailboxes[0].externalId).toBe('goog-0');
    expect(retried.mailboxes[1].status).toBe('PENDING');
    expect(retried.mailboxes[1].lastError).toBeNull();

    expect(retried.auditLogs).toHaveLength(1);
    expect(retried.auditLogs[0]).toMatchObject({
      fromStatus: 'FAILED',
      toStatus: 'PENDING',
      actorType: 'ADMIN',
      actorId: admin.id,
      reason: 'Transient provider error',
    });
  });

  it('rejects retrying ACTIVE, PENDING, or nonexistent orders', async () => {
    const { customer, admin } = await seedActors();

    const activeOrder = await prisma.order.create({
      data: {
        customerId: customer.id,
        domain: 'active.example.com',
        provider: 'GOOGLE',
        mailboxCount: 1,
        status: 'ACTIVE',
        idempotencyKey: 'active-key-0001',
      },
    });

    const pendingOrder = await prisma.order.create({
      data: {
        customerId: customer.id,
        domain: 'pending.example.com',
        provider: 'MICROSOFT',
        mailboxCount: 1,
        status: 'PENDING',
        idempotencyKey: 'pending-key-0001',
      },
    });

    await expect(
      retryOrderService.execute({
        orderId: activeOrder.id,
        adminId: admin.id,
      }),
    ).rejects.toBeInstanceOf(InvalidTransitionError);

    await expect(
      retryOrderService.execute({
        orderId: pendingOrder.id,
        adminId: admin.id,
      }),
    ).rejects.toBeInstanceOf(InvalidTransitionError);

    await expect(
      retryOrderService.execute({
        orderId: 'missing-order-id',
        adminId: admin.id,
      }),
    ).rejects.toBeInstanceOf(OrderNotFoundError);
  });

  it('allows only one winner on concurrent retries and records exactly one audit row', async () => {
    const { customer, admin } = await seedActors();

    const failedOrder = await prisma.order.create({
      data: {
        customerId: customer.id,
        domain: 'race.example.com',
        provider: 'GOOGLE',
        mailboxCount: 1,
        status: 'FAILED',
        idempotencyKey: 'race-retry-0001',
      },
    });

    const outcomes = await Promise.allSettled([
      retryOrderService.execute({
        orderId: failedOrder.id,
        adminId: admin.id,
        reason: 'Admin 1 retry',
      }),
      retryOrderService.execute({
        orderId: failedOrder.id,
        adminId: admin.id,
        reason: 'Admin 2 retry',
      }),
    ]);

    const fulfilled = outcomes.filter((o) => o.status === 'fulfilled');
    const rejected = outcomes.filter((o) => o.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(
      rejected[0].reason instanceof ConcurrentModificationError ||
        rejected[0].reason instanceof InvalidTransitionError,
    ).toBe(true);

    const audits = await prisma.auditLog.findMany({
      where: { orderId: failedOrder.id },
    });
    expect(audits).toHaveLength(1);
    expect(audits[0].toStatus).toBe('PENDING');
  });

  it('rejects UPDATE and DELETE on AuditLog via database trigger', async () => {
    const { customer, admin } = await seedActors();

    const failedOrder = await prisma.order.create({
      data: {
        customerId: customer.id,
        domain: 'immutable-audit.example.com',
        provider: 'GOOGLE',
        mailboxCount: 1,
        status: 'FAILED',
        idempotencyKey: 'immutable-audit-0001',
      },
    });

    const { order } = await retryOrderService.execute({
      orderId: failedOrder.id,
      adminId: admin.id,
      reason: 'Audit immutability check',
    });

    const auditId = order.auditLogs[0].id;

    await expect(
      prisma.auditLog.update({
        where: { id: auditId },
        data: { reason: 'Tampered reason' },
      }),
    ).rejects.toThrow(/append-only/i);

    await expect(
      prisma.auditLog.delete({
        where: { id: auditId },
      }),
    ).rejects.toThrow(/append-only/i);

    const remaining = await prisma.auditLog.findUnique({
      where: { id: auditId },
    });
    expect(remaining?.reason).toBe('Audit immutability check');
  });
});
