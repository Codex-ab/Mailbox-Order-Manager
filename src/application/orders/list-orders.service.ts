import type {
  ListOrdersResult,
  OrderRepository,
} from '@/application/ports/order.repository';
import type {
  OrderStatus,
  ProviderType,
  UserRole,
} from '@/domain/order/order.types';

export interface ListOrdersInput {
  actor: {
    id: string;
    role: UserRole;
  };
  status?: OrderStatus;
  provider?: ProviderType;
  page: number;
  pageSize: number;
}

export class ListOrdersService {
  constructor(private readonly orderRepository: OrderRepository) {}

  async execute(input: ListOrdersInput): Promise<ListOrdersResult> {
    return this.orderRepository.list({
      customerId: input.actor.role === 'CUSTOMER' ? input.actor.id : undefined,
      status: input.status,
      provider: input.provider,
      page: input.page,
      pageSize: input.pageSize,
    });
  }
}
