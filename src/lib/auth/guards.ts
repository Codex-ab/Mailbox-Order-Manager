import type { UserPublicRecord } from '@/application/ports/user.repository';
import type { UserRole } from '@/domain/order/order.types';
import { ForbiddenError, UnauthorizedError } from '@/domain/shared/errors';
import { getUserRepository } from '@/infrastructure/container';
import { getSessionFromCookies } from '@/lib/auth/session';

export async function getCurrentUser(): Promise<UserPublicRecord | null> {
  const session = await getSessionFromCookies();
  if (!session) {
    return null;
  }

  const user = await getUserRepository().findById(session.userId);
  if (!user) {
    return null;
  }

  return user;
}

export async function requireUser(): Promise<UserPublicRecord> {
  const user = await getCurrentUser();
  if (!user) {
    throw new UnauthorizedError();
  }
  return user;
}

export async function requireRole(role: UserRole): Promise<UserPublicRecord> {
  const user = await requireUser();
  if (user.role !== role) {
    throw new ForbiddenError(`Requires ${role} role`);
  }
  return user;
}
