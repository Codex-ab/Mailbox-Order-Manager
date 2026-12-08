import type {
  CreateOrderRepositoryResult,
  CreateOrderWithMailboxesInput,
  ListOrdersFilter,
  ListOrdersResult,
  OrderRepository,
  TransitionStatusInput,
} from '@/application/ports/order.repository';
import { ConcurrentModificationError } from '@/domain/order/order.errors';
import type {
  AuditLogRecord,
  OrderDetailRecord,
  OrderRecord,
} from '@/domain/order/order.types';
import { Prisma, type PrismaClient } from '@/generated/prisma/client';

const ORDER_DETAIL_INCLUDE = {
  mailboxes: {
    orderBy: { index: 'asc' as const },
  },
  auditLogs: {
    orderBy: { createdAt: 'asc' as const },
  },
} satisfies Prisma.OrderInclude;

type PrismaOrderWithDetails = Prisma.OrderGetPayload<{
  include: typeof ORDER_DETAIL_INCLUDE;
}>;

type PrismaOrderRow = Prisma.OrderGetPayload<Record<string, never>>;

function mapMetadata(
  value: Prisma.JsonValue | null,
): Record<string, unknown> | null {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function mapOrderRow(row: PrismaOrderRow): OrderRecord {
  return {
    id: row.id,
    customerId: row.customerId,
    domain: row.domain,
    provider: row.provider,
    mailboxCount: row.mailboxCount,
    status: row.status,
    idempotencyKey: row.idempotencyKey,
    attempt: row.attempt,
    lockedBy: row.lockedBy,
    lockedUntil: row.lockedUntil,
    lastError: row.lastError,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapOrderDetail(row: PrismaOrderWithDetails): OrderDetailRecord {
  const auditLogs: AuditLogRecord[] = row.auditLogs.map((entry) => ({
    id: entry.id,
    orderId: entry.orderId,
    fromStatus: entry.fromStatus,
    toStatus: entry.toStatus,
    actorType: entry.actorType,
    actorId: entry.actorId,
    reason: entry.reason,
    metadata: mapMetadata(entry.metadata),
    createdAt: entry.createdAt,
  }));

  return {
    ...mapOrderRow(row),
    mailboxes: row.mailboxes.map((mb) => ({
      id: mb.id,
      orderId: mb.orderId,
      index: mb.index,
      status: mb.status,
      externalId: mb.externalId,
      idempotencyKey: mb.idempotencyKey,
      lastError: mb.lastError,
      createdAt: mb.createdAt,
      updatedAt: mb.updatedAt,
    })),
    auditLogs,
  };
}

const TX_OPTIONS = {
  maxWait: 10_000,
  timeout: 15_000,
} as const;

const ORDER_IDEMPOTENCY_INDEX = 'Order_customerId_idempotencyKey_key';

function matchesIdempotencyTarget(candidate: unknown): boolean {
  if (typeof candidate === 'string') {
    return candidate === ORDER_IDEMPOTENCY_INDEX;
  }
  if (Array.isArray(candidate)) {
    return (
      candidate.includes('customerId') && candidate.includes('idempotencyKey')
    );
  }
  return false;
}

export function isOrderIdempotencyConflict(error: unknown): boolean {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  ) {
    return false;
  }

  const meta = error.meta as
    | {
        target?: unknown;
        driverAdapterError?: {
          cause?: {
            constraint?: {
              index?: unknown;
              fields?: unknown;
            };
          };
        };
      }
    | undefined;

  if (!meta) {
    return false;
  }

  if (matchesIdempotencyTarget(meta.target)) {
    return true;
  }

  const constraint = meta.driverAdapterError?.cause?.constraint;
  if (constraint) {
    return (
      matchesIdempotencyTarget(constraint.index) ||
      matchesIdempotencyTarget(constraint.fields)
    );
  }

  return false;
}

export class PrismaOrderRepository implements OrderRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async createWithMailboxes(
    input: CreateOrderWithMailboxesInput,
  ): Promise<CreateOrderRepositoryResult> {
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const order = await tx.order.create({
          data: {
            customerId: input.customerId,
            domain: input.domain,
            provider: input.provider,
            mailboxCount: input.mailboxCount,
            status: 'PENDING',
            idempotencyKey: input.idempotencyKey,
          },
        });

        const mailboxRows = Array.from(
          { length: input.mailboxCount },
          (_unused, index) => ({
            orderId: order.id,
            index,
            status: 'PENDING' as const,
            idempotencyKey: `${order.id}:${index}`,
          }),
        );

        const mailboxes = await tx.mailbox.createManyAndReturn({
          data: mailboxRows,
        });

        const auditLog = await tx.auditLog.create({
          data: {
            orderId: order.id,
            fromStatus: null,
            toStatus: 'PENDING',
            actorType: 'CUSTOMER',
            actorId: input.customerId,
            reason: 'Order created',
            metadata: {
              domain: input.domain,
              provider: input.provider,
              mailboxCount: input.mailboxCount,
            },
          },
        });

        return mapOrderDetail({
          ...order,
          mailboxes: [...mailboxes].sort((a, b) => a.index - b.index),
          auditLogs: [auditLog],
        });
      }, TX_OPTIONS);

      return { kind: 'created', order: created };
    } catch (error) {
      // Catch P2002 outside the transaction so PostgreSQL's aborted transaction state
      // does not interfere with subsequent idempotent lookup.
      if (isOrderIdempotencyConflict(error)) {
        return { kind: 'duplicate_key' };
      }
      throw error;
    }
  }

  async findByCustomerAndKey(
    customerId: string,
    idempotencyKey: string,
  ): Promise<OrderDetailRecord | null> {
    const order = await this.prisma.order.findUnique({
      where: {
        customerId_idempotencyKey: {
          customerId,
          idempotencyKey,
        },
      },
      include: ORDER_DETAIL_INCLUDE,
    });

    return order ? mapOrderDetail(order) : null;
  }

  async findById(orderId: string): Promise<OrderDetailRecord | null> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: ORDER_DETAIL_INCLUDE,
    });

    return order ? mapOrderDetail(order) : null;
  }

  async list(filter: ListOrdersFilter): Promise<ListOrdersResult> {
    const where: Prisma.OrderWhereInput = {
      ...(filter.customerId ? { customerId: filter.customerId } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.provider ? { provider: filter.provider } : {}),
    };

    const skip = (filter.page - 1) * filter.pageSize;

    const [rows, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: filter.pageSize,
      }),
      this.prisma.order.count({ where }),
    ]);

    return {
      items: rows.map(mapOrderRow),
      total,
      page: filter.page,
      pageSize: filter.pageSize,
    };
  }

  async transitionStatus(
    input: TransitionStatusInput,
  ): Promise<OrderDetailRecord> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.order.updateMany({
        where: {
          id: input.orderId,
          status: input.fromStatus,
        },
        data: {
          status: input.toStatus,
          ...(input.clearLock
            ? { lockedBy: null, lockedUntil: null, lastError: null }
            : {}),
        },
      });

      if (result.count === 0) {
        throw new ConcurrentModificationError(input.orderId);
      }

      if (input.resetFailedMailboxes) {
        await tx.mailbox.updateMany({
          where: {
            orderId: input.orderId,
            status: 'FAILED',
          },
          data: {
            status: 'PENDING',
            lastError: null,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          orderId: input.orderId,
          fromStatus: input.fromStatus,
          toStatus: input.toStatus,
          actorType: input.actor.type,
          actorId: input.actor.id,
          reason: input.reason ?? null,
          metadata: input.metadata
            ? (input.metadata as Prisma.InputJsonValue)
            : undefined,
        },
      });

      return tx.order.findUniqueOrThrow({
        where: { id: input.orderId },
        include: ORDER_DETAIL_INCLUDE,
      });
    }, TX_OPTIONS);

    return mapOrderDetail(updated);
  }
}
