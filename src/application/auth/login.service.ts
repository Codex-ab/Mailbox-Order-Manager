import bcrypt from 'bcryptjs';
import type {
  UserPublicRecord,
  UserRepository,
} from '@/application/ports/user.repository';
import { UnauthorizedError } from '@/domain/shared/errors';

export interface LoginInput {
  email: string;
  password: string;
}

export class LoginService {
  constructor(private readonly userRepository: UserRepository) {}

  async execute(input: LoginInput): Promise<{ user: UserPublicRecord }> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const user = await this.userRepository.findByEmail(normalizedEmail);

    if (!user) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const passwordValid = await bcrypt.compare(input.password, user.passwordHash);
    if (!passwordValid) {
      throw new UnauthorizedError('Invalid email or password');
    }

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    };
  }
}
