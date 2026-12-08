import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { Role } from '../src/generated/prisma/client';
import { createPrismaClient } from '../src/infrastructure/database/prisma';

const SEED_USERS = [
  {
    email: 'customer@example.com',
    password: 'Customer123!',
    name: 'Acme Customer',
    role: Role.CUSTOMER,
  },
  {
    email: 'customer2@example.com',
    password: 'Customer123!',
    name: 'Beta Customer',
    role: Role.CUSTOMER,
  },
  {
    email: 'admin@example.com',
    password: 'Admin123!',
    name: 'Operations Admin',
    role: Role.ADMIN,
  },
] as const;

async function main(): Promise<void> {
  const prisma = createPrismaClient(process.env.DATABASE_URL);

  try {
    for (const account of SEED_USERS) {
      const passwordHash = await bcrypt.hash(account.password, 10);
      await prisma.user.upsert({
        where: { email: account.email },
        update: {
          name: account.name,
          role: account.role,
          passwordHash,
        },
        create: {
          email: account.email,
          name: account.name,
          role: account.role,
          passwordHash,
        },
      });
    }

    console.log(`Seeded ${SEED_USERS.length} users successfully.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('Database seed failed:', err);
  process.exit(1);
});
