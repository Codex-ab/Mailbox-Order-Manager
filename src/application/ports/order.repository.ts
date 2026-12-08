import type {
  OrderActor,
  OrderDetailRecord,
  OrderRecord,
  OrderStatus,
  ProviderType,
} from '@/domain/order/order.types';

export interface CreateOrderWithMailboxesInput {
  customerId: string;
  domain: string;
  provider: ProviderType;
  mailboxCount: number;
  idempotencyKey: string;
}

export type CreateOrderRepositoryResult =
  | { kind: 'created'; order: OrderDetailRecord }
  | { kind: 'duplicate_key' };

export interface ListOrdersFilter {
  customerId?: string;
  status?: OrderStatus;
  provider?: ProviderType;
  page: number;
  pageSize: number;
}

export interface ListOrdersResult {
  items: OrderRecord[];
  total: number;
  page: number;
  pageSize: number;
}

export interface TransitionStatusInput {
  orderId: string;
  fromStatus: OrderStatus;
  toStatus: OrderStatus;
  actor: OrderActor;
  reason?: string;
  metadata?: Record<string, unknown>;
  clearLock?: boolean;
  resetFailedMailboxes?: boolean;
}

export interface OrderRepository {
  createWithMailboxes(
    input: CreateOrderWithMailboxesInput,
  ): Promise<CreateOrderRepositoryResult>;

  findByCustomerAndKey(
    customerId: string,
    idempotencyKey: string,
  ): Promise<OrderDetailRecord | null>;

  findById(orderId: string): Promise<OrderDetailRecord | null>;

  list(filter: ListOrdersFilter): Promise<ListOrdersResult>;

  transitionStatus(input: TransitionStatusInput): Promise<OrderDetailRecord>;
}
