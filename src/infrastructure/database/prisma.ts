import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@/generated/prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

/**
 * Instantiates a PrismaClient backed by @prisma/adapter-pg.
 * Prisma CLI honors the `?schema=` query param for migrations, while node-postgres
 * ignores it at runtime, so we extract `schema`, strip it from the connection URL,
 * and pass `{ schema }` explicitly to PrismaPg.
 */
export function createPrismaClient(databaseUrl?: string): PrismaClient {
  const rawUrl = databaseUrl ?? process.env.DATABASE_URL;
  if (!rawUrl) {
    throw new Error('DATABASE_URL environment variable is required');
  }

  const parsed = new URL(rawUrl);
  const schema = parsed.searchParams.get('schema');
  parsed.searchParams.delete('schema');
  const connectionString = parsed.toString();

  const adapter = new PrismaPg(
    { connectionString },
    schema ? { schema } : undefined,
  );

  return new PrismaClient({ adapter });
}

export function getPrisma(): PrismaClient {
  if (globalForPrisma.prisma) {
    return globalForPrisma.prisma;
  }

  const client = createPrismaClient();
  if (process.env.NODE_ENV !== 'production') {
    globalForPrisma.prisma = client;
  }
  return client;
}

export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop, receiver) {
    const client = getPrisma();
    const value = Reflect.get(client, prop, receiver);
    return typeof value === 'function' ? value.bind(client) : value;
  },
});
