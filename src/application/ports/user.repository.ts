import type { UserRole } from '@/domain/order/order.types';

export interface UserPublicRecord {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface UserAuthRecord extends UserPublicRecord {
  passwordHash: string;
}

export interface UserRepository {
  findByEmail(email: string): Promise<UserAuthRecord | null>;
  findById(id: string): Promise<UserPublicRecord | null>;
}
