import { DomainError } from '../shared/errors';
import type { ActorType, OrderStatus } from './order.types';

export class InvalidTransitionError extends DomainError {
  constructor(from: OrderStatus, to: OrderStatus) {
    super(
      'INVALID_TRANSITION',
      `Order status transition from ${from} to ${to} is not permitted`,
    );
  }
}

export class UnauthorizedTransitionError extends DomainError {
  constructor(from: OrderStatus, to: OrderStatus, actorType: ActorType) {
    super(
      'UNAUTHORIZED_TRANSITION',
      `Actor ${actorType} is not authorized to transition order from ${from} to ${to}`,
    );
  }
}

export class OrderNotFoundError extends DomainError {
  constructor(orderId?: string) {
    super(
      'ORDER_NOT_FOUND',
      orderId ? `Order ${orderId} was not found` : 'Order was not found',
    );
  }
}

export class IdempotencyKeyReusedError extends DomainError {
  constructor() {
    super(
      'IDEMPOTENCY_KEY_REUSED',
      'Idempotency-Key was already used with different order parameters',
    );
  }
}

export class ConcurrentModificationError extends DomainError {
  constructor(orderId: string) {
    super(
      'CONCURRENT_MODIFICATION',
      `Order ${orderId} was modified concurrently; reload and retry`,
    );
  }
}

export class InvalidOrderRuleError extends DomainError {
  constructor(message: string) {
    super('INVALID_ORDER_RULE', message);
  }
}
