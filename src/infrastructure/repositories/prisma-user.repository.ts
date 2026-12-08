import type {
  UserAuthRecord,
  UserPublicRecord,
  UserRepository,
} from '@/application/ports/user.repository';
import type { PrismaClient } from '@/generated/prisma/client';

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findByEmail(email: string): Promise<UserAuthRecord | null> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        passwordHash: true,
      },
    });
    return user;
  }

  async findById(id: string): Promise<UserPublicRecord | null> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
      },
    });
    return user;
  }
}
