import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { CreateOrderService } from '@/application/orders/create-order.service';
import { GetOrderService } from '@/application/orders/get-order.service';
import { ListOrdersService } from '@/application/orders/list-orders.service';
import {
  IdempotencyKeyReusedError,
  OrderNotFoundError,
} from '@/domain/order/order.errors';
import type { PrismaClient } from '@/generated/prisma/client';
import { PrismaOrderRepository } from '@/infrastructure/repositories/prisma-order.repository';
import { createOrderSchema } from '@/lib/validation/order.schemas';
import {
  canRunIntegrationTests,
  createTestPrismaClient,
  resetTestDatabase,
} from './helpers/test-db';

const dbAvailable = await canRunIntegrationTests();

describe.skipIf(!dbAvailable)('Order creation & idempotency (integration)', () => {
  let prisma: PrismaClient;
  let schema: string;
  let createOrderService: CreateOrderService;
  let getOrderService: GetOrderService;
  let listOrdersService: ListOrdersService;

  beforeAll(() => {
    const setup = createTestPrismaClient();
    prisma = setup.prisma;
    schema = setup.schema;

    const repo = new PrismaOrderRepository(prisma);
    createOrderService = new CreateOrderService(repo);
    getOrderService = new GetOrderService(repo);
    listOrdersService = new ListOrdersService(repo);
  });

  beforeEach(async () => {
    await resetTestDatabase(prisma, schema);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.$disconnect();
    }
  });

  async function seedCustomer(email: string) {
    return prisma.user.create({
      data: {
        email,
        name: 'Test Customer',
        passwordHash: 'not-used-in-service-test',
        role: 'CUSTOMER',
      },
    });
  }

  it('creates an order with N mailboxes and an initial PENDING audit row', async () => {
    const customer = await seedCustomer('c1@example.com');

    const result = await createOrderService.execute({
      customerId: customer.id,
      domain: '  ACME.COM ',
      provider: 'GOOGLE',
      mailboxCount: 3,
      idempotencyKey: 'key-create-0001',
    });

    expect(result.created).toBe(true);
    expect(result.order.domain).toBe('acme.com');
    expect(result.order.status).toBe('PENDING');
    expect(result.order.mailboxes).toHaveLength(3);
    expect(result.order.mailboxes.map((m) => m.index)).toEqual([0, 1, 2]);
    expect(result.order.mailboxes.map((m) => m.idempotencyKey)).toEqual([
      `${result.order.id}:0`,
      `${result.order.id}:1`,
      `${result.order.id}:2`,
    ]);
    expect(result.order.auditLogs).toHaveLength(1);
    expect(result.order.auditLogs[0]).toMatchObject({
      fromStatus: null,
      toStatus: 'PENDING',
      actorType: 'CUSTOMER',
      actorId: customer.id,
    });
  });

  it('returns the original order on sequential duplicate submission', async () => {
    const customer = await seedCustomer('c1@example.com');

    const first = await createOrderService.execute({
      customerId: customer.id,
      domain: 'acme.com',
      provider: 'MICROSOFT',
      mailboxCount: 2,
      idempotencyKey: 'key-seq-0001',
    });

    const second = await createOrderService.execute({
      customerId: customer.id,
      domain: 'acme.com',
      provider: 'MICROSOFT',
      mailboxCount: 2,
      idempotencyKey: 'key-seq-0001',
    });

    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.order.id).toBe(first.order.id);
    expect(await prisma.order.count()).toBe(1);
  });

  it('creates exactly one order when 5 identical requests arrive concurrently', async () => {
    const customer = await seedCustomer('c1@example.com');

    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        createOrderService.execute({
          customerId: customer.id,
          domain: 'concurrent.example.com',
          provider: 'GOOGLE',
          mailboxCount: 4,
          idempotencyKey: 'key-concurrent-0001',
        }),
      ),
    );

    const uniqueIds = new Set(results.map((r) => r.order.id));
    expect(uniqueIds.size).toBe(1);
    expect(results.filter((r) => r.created)).toHaveLength(1);
    expect(results.filter((r) => !r.created)).toHaveLength(4);
    expect(await prisma.order.count()).toBe(1);
    expect(await prisma.mailbox.count()).toBe(4);
    expect(await prisma.auditLog.count()).toBe(1);
  });

  it('allows two different customers to reuse the same idempotency key', async () => {
    const c1 = await seedCustomer('c1@example.com');
    const c2 = await seedCustomer('c2@example.com');

    const first = await createOrderService.execute({
      customerId: c1.id,
      domain: 'alpha.com',
      provider: 'GOOGLE',
      mailboxCount: 1,
      idempotencyKey: 'shared-client-key-01',
    });

    const second = await createOrderService.execute({
      customerId: c2.id,
      domain: 'alpha.com',
      provider: 'GOOGLE',
      mailboxCount: 1,
      idempotencyKey: 'shared-client-key-01',
    });

    expect(first.order.id).not.toBe(second.order.id);
    expect(await prisma.order.count()).toBe(2);
  });

  it('throws IdempotencyKeyReusedError when the same key is sent with a different payload', async () => {
    const customer = await seedCustomer('c1@example.com');

    await createOrderService.execute({
      customerId: customer.id,
      domain: 'alpha.com',
      provider: 'GOOGLE',
      mailboxCount: 2,
      idempotencyKey: 'key-mismatch-0001',
    });

    await expect(
      createOrderService.execute({
        customerId: customer.id,
        domain: 'alpha.com',
        provider: 'GOOGLE',
        mailboxCount: 3,
        idempotencyKey: 'key-mismatch-0001',
      }),
    ).rejects.toBeInstanceOf(IdempotencyKeyReusedError);
  });

  it('rejects mailbox counts outside 1..50 in validation and DB CHECK constraint', async () => {
    expect(
      createOrderSchema.safeParse({
        domain: 'acme.com',
        provider: 'GOOGLE',
        mailboxCount: 0,
      }).success,
    ).toBe(false);

    expect(
      createOrderSchema.safeParse({
        domain: 'acme.com',
        provider: 'GOOGLE',
        mailboxCount: 51,
      }).success,
    ).toBe(false);

    const customer = await seedCustomer('c1@example.com');

    await expect(
      prisma.order.create({
        data: {
          customerId: customer.id,
          domain: 'acme.com',
          provider: 'GOOGLE',
          mailboxCount: 51,
          idempotencyKey: 'key-db-check-0001',
        },
      }),
    ).rejects.toThrow();
  });

  it('prevents one customer from viewing or listing another customer orders', async () => {
    const c1 = await seedCustomer('c1@example.com');
    const c2 = await seedCustomer('c2@example.com');

    const { order } = await createOrderService.execute({
      customerId: c1.id,
      domain: 'private.com',
      provider: 'MICROSOFT',
      mailboxCount: 1,
      idempotencyKey: 'key-ownership-0001',
    });

    await expect(
      getOrderService.execute({
        orderId: order.id,
        actor: { id: c2.id, role: 'CUSTOMER' },
      }),
    ).rejects.toBeInstanceOf(OrderNotFoundError);

    const listForC2 = await listOrdersService.execute({
      actor: { id: c2.id, role: 'CUSTOMER' },
      page: 1,
      pageSize: 20,
    });
    expect(listForC2.total).toBe(0);
    expect(listForC2.items).toHaveLength(0);
  });
});
