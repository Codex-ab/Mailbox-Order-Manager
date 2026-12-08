import { LoginService } from '@/application/auth/login.service';
import type { UserRepository } from '@/application/ports/user.repository';
import { getPrisma } from '@/infrastructure/database/prisma';
import { PrismaUserRepository } from '@/infrastructure/repositories/prisma-user.repository';

export function getUserRepository(): UserRepository {
  return new PrismaUserRepository(getPrisma());
}

export function getLoginService(): LoginService {
  return new LoginService(getUserRepository());
}
