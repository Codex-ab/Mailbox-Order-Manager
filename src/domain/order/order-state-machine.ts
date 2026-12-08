import { InvalidTransitionError, UnauthorizedTransitionError } from './order.errors';
import type { ActorType, OrderStatus } from './order.types';

/**
 * Authoritative state transition table for Order lifecycle.
 * Keys map current status -> target status -> allowed actor types.
 */
export const ORDER_TRANSITIONS: Record<
  OrderStatus,
  Partial<Record<OrderStatus, readonly ActorType[]>>
> = {
  PENDING: {
    PROVISIONING: ['WORKER'],
  },
  PROVISIONING: {
    ACTIVE: ['WORKER'],
    FAILED: ['WORKER', 'SYSTEM'],
  },
  ACTIVE: {},
  FAILED: {
    PENDING: ['ADMIN'],
  },
};

export function canTransition(
  from: OrderStatus,
  to: OrderStatus,
  actorType: ActorType,
): boolean {
  const allowedActors = ORDER_TRANSITIONS[from][to];
  if (!allowedActors) {
    return false;
  }
  return allowedActors.includes(actorType);
}

export function assertTransition(
  from: OrderStatus,
  to: OrderStatus,
  actorType: ActorType,
): void {
  const allowedActors = ORDER_TRANSITIONS[from][to];
  if (!allowedActors) {
    throw new InvalidTransitionError(from, to);
  }
  if (!allowedActors.includes(actorType)) {
    throw new UnauthorizedTransitionError(from, to, actorType);
  }
}
