import type { OrderRepository } from '@/application/ports/order.repository';
import { OrderNotFoundError } from '@/domain/order/order.errors';
import type { OrderDetailRecord, UserRole } from '@/domain/order/order.types';

export interface GetOrderInput {
  orderId: string;
  actor: {
    id: string;
    role: UserRole;
  };
}

export class GetOrderService {
  constructor(private readonly orderRepository: OrderRepository) {}

  async execute(input: GetOrderInput): Promise<OrderDetailRecord> {
    const order = await this.orderRepository.findById(input.orderId);
    if (!order) {
      throw new OrderNotFoundError(input.orderId);
    }

    if (input.actor.role === 'CUSTOMER' && order.customerId !== input.actor.id) {
      throw new OrderNotFoundError(input.orderId);
    }

    return order;
  }
}
