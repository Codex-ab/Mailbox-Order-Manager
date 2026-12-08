import { LoginService } from '@/application/auth/login.service';
import { CreateOrderService } from '@/application/orders/create-order.service';
import { GetOrderService } from '@/application/orders/get-order.service';
import { ListOrdersService } from '@/application/orders/list-orders.service';
import { RetryOrderService } from '@/application/orders/retry-order.service';
import type { OrderRepository } from '@/application/ports/order.repository';
import type { UserRepository } from '@/application/ports/user.repository';
import { getPrisma } from '@/infrastructure/database/prisma';
import { PrismaOrderRepository } from '@/infrastructure/repositories/prisma-order.repository';
import { PrismaUserRepository } from '@/infrastructure/repositories/prisma-user.repository';

export function getUserRepository(): UserRepository {
  return new PrismaUserRepository(getPrisma());
}

export function getOrderRepository(): OrderRepository {
  return new PrismaOrderRepository(getPrisma());
}

export function getLoginService(): LoginService {
  return new LoginService(getUserRepository());
}

export function getCreateOrderService(): CreateOrderService {
  return new CreateOrderService(getOrderRepository());
}

export function getRetryOrderService(): RetryOrderService {
  return new RetryOrderService(getOrderRepository());
}

export function getGetOrderService(): GetOrderService {
  return new GetOrderService(getOrderRepository());
}

export function getListOrdersService(): ListOrdersService {
  return new ListOrdersService(getOrderRepository());
}
