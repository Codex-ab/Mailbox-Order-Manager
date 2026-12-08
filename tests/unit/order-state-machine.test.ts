import { describe, expect, it } from 'vitest';
import {
  assertTransition,
  canTransition,
} from '@/domain/order/order-state-machine';
import {
  InvalidTransitionError,
  UnauthorizedTransitionError,
} from '@/domain/order/order.errors';
import {
  ACTOR_TYPES,
  ORDER_STATUSES,
  type ActorType,
  type OrderStatus,
} from '@/domain/order/order.types';

const ALLOWED_TUPLES = new Set<string>([
  'PENDING->PROVISIONING:WORKER',
  'PROVISIONING->ACTIVE:WORKER',
  'PROVISIONING->FAILED:WORKER',
  'PROVISIONING->FAILED:SYSTEM',
  'FAILED->PENDING:ADMIN',
]);

const VALID_EDGES = new Set<string>([
  'PENDING->PROVISIONING',
  'PROVISIONING->ACTIVE',
  'PROVISIONING->FAILED',
  'FAILED->PENDING',
]);

const MATRIX: Array<{ from: OrderStatus; to: OrderStatus; actor: ActorType }> =
  [];
for (const from of ORDER_STATUSES) {
  for (const to of ORDER_STATUSES) {
    for (const actor of ACTOR_TYPES) {
      MATRIX.push({ from, to, actor });
    }
  }
}

describe('OrderStateMachine', () => {
  it('enumerates all 64 (from, to, actor) combinations', () => {
    expect(MATRIX).toHaveLength(64);
  });

  it.each(MATRIX)(
    '$from -> $to as $actor',
    ({ from, to, actor }) => {
      const tupleKey = `${from}->${to}:${actor}`;
      const edgeKey = `${from}->${to}`;
      const expectedAllowed = ALLOWED_TUPLES.has(tupleKey);

      expect(canTransition(from, to, actor)).toBe(expectedAllowed);

      if (expectedAllowed) {
        expect(() => assertTransition(from, to, actor)).not.toThrow();
      } else if (VALID_EDGES.has(edgeKey)) {
        expect(() => assertTransition(from, to, actor)).toThrow(
          UnauthorizedTransitionError,
        );
      } else {
        expect(() => assertTransition(from, to, actor)).toThrow(
          InvalidTransitionError,
        );
      }
    },
  );

  it('rejects PENDING -> ACTIVE directly', () => {
    expect(() => assertTransition('PENDING', 'ACTIVE', 'WORKER')).toThrow(
      InvalidTransitionError,
    );
  });

  it('rejects ACTIVE -> FAILED', () => {
    expect(() => assertTransition('ACTIVE', 'FAILED', 'WORKER')).toThrow(
      InvalidTransitionError,
    );
  });

  it('rejects ACTIVE -> PENDING', () => {
    expect(() => assertTransition('ACTIVE', 'PENDING', 'ADMIN')).toThrow(
      InvalidTransitionError,
    );
  });

  it('rejects FAILED -> PENDING for non-ADMIN actors (WORKER and CUSTOMER)', () => {
    expect(() => assertTransition('FAILED', 'PENDING', 'WORKER')).toThrow(
      UnauthorizedTransitionError,
    );
    expect(() => assertTransition('FAILED', 'PENDING', 'CUSTOMER')).toThrow(
      UnauthorizedTransitionError,
    );
  });
});
