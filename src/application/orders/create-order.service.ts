import type { OrderRepository } from '@/application/ports/order.repository';
import {
  IdempotencyKeyReusedError,
  OrderNotFoundError,
} from '@/domain/order/order.errors';
import {
  assertValidMailboxCount,
  normalizeDomain,
  normalizeIdempotencyKey,
} from '@/domain/order/order.rules';
import type {
  OrderDetailRecord,
  ProviderType,
} from '@/domain/order/order.types';

export interface CreateOrderInput {
  customerId: string;
  domain: string;
  provider: ProviderType;
  mailboxCount: number;
  idempotencyKey: string;
}

export interface CreateOrderResult {
  order: OrderDetailRecord;
  created: boolean;
}

export class CreateOrderService {
  constructor(private readonly orderRepository: OrderRepository) {}

  async execute(input: CreateOrderInput): Promise<CreateOrderResult> {
    const domain = normalizeDomain(input.domain);
    const idempotencyKey = normalizeIdempotencyKey(input.idempotencyKey);
    assertValidMailboxCount(input.mailboxCount);

    const createResult = await this.orderRepository.createWithMailboxes({
      customerId: input.customerId,
      domain,
      provider: input.provider,
      mailboxCount: input.mailboxCount,
      idempotencyKey,
    });

    if (createResult.kind === 'created') {
      return { order: createResult.order, created: true };
    }

    const existing = await this.orderRepository.findByCustomerAndKey(
      input.customerId,
      idempotencyKey,
    );

    if (!existing) {
      throw new OrderNotFoundError();
    }

    if (
      existing.domain !== domain ||
      existing.provider !== input.provider ||
      existing.mailboxCount !== input.mailboxCount
    ) {
      throw new IdempotencyKeyReusedError();
    }

    return { order: existing, created: false };
  }
}
