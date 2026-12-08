import type { OrderRepository } from '@/application/ports/order.repository';
import { assertTransition } from '@/domain/order/order-state-machine';
import { OrderNotFoundError } from '@/domain/order/order.errors';
import type { OrderDetailRecord } from '@/domain/order/order.types';

export interface RetryOrderInput {
  orderId: string;
  adminId: string;
  reason?: string;
}

export class RetryOrderService {
  constructor(private readonly orderRepository: OrderRepository) {}

  async execute(input: RetryOrderInput): Promise<{ order: OrderDetailRecord }> {
    const existing = await this.orderRepository.findById(input.orderId);
    if (!existing) {
      throw new OrderNotFoundError(input.orderId);
    }

    assertTransition(existing.status, 'PENDING', 'ADMIN');

    const updated = await this.orderRepository.transitionStatus({
      orderId: input.orderId,
      fromStatus: 'FAILED',
      toStatus: 'PENDING',
      actor: {
        type: 'ADMIN',
        id: input.adminId,
      },
      reason: input.reason ?? 'Manual admin retry',
      clearLock: true,
      resetFailedMailboxes: true,
    });

    return { order: updated };
  }
}
