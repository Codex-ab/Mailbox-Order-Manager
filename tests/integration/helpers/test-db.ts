import 'dotenv/config';
import net from 'node:net';
import { Prisma, type PrismaClient } from '@/generated/prisma/client';
import { createPrismaClient } from '@/infrastructure/database/prisma';

const SAFE_SCHEMA_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

export interface TestDatabaseContext {
  url: string;
  schema: string;
}

export function resolveTestDatabaseConfig(): TestDatabaseContext | null {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    return null;
  }

  const parsed = new URL(url);
  const schema = parsed.searchParams.get('schema');
  if (!schema || schema === 'public') {
    throw new Error(
      `Refusing to run integration tests without a non-public ?schema= parameter in TEST_DATABASE_URL (got: ${schema ?? 'none'})`,
    );
  }

  if (!SAFE_SCHEMA_RE.test(schema)) {
    throw new Error(`Unsafe schema name in TEST_DATABASE_URL: ${schema}`);
  }

  return { url, schema };
}

async function isPortReachable(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const done = (ok: boolean) => {
      socket.destroy();
      resolve(ok);
    };

    socket.setTimeout(5000);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

export async function canRunIntegrationTests(): Promise<boolean> {
  const config = resolveTestDatabaseConfig();
  if (!config) {
    return false;
  }

  const parsed = new URL(config.url);
  const port = parsed.port ? Number(parsed.port) : 5432;
  return isPortReachable(parsed.hostname, port);
}

export function createTestPrismaClient(): {
  prisma: PrismaClient;
  schema: string;
} {
  const config = resolveTestDatabaseConfig();
  if (!config) {
    throw new Error('TEST_DATABASE_URL is not configured');
  }

  return {
    prisma: createPrismaClient(config.url),
    schema: config.schema,
  };
}

export async function resetTestDatabase(
  prisma: PrismaClient,
  schema: string,
): Promise<void> {
  if (!SAFE_SCHEMA_RE.test(schema) || schema === 'public') {
    throw new Error(`Refusing to truncate unsafe schema: ${schema}`);
  }

  await prisma.$executeRaw(
    Prisma.raw(
      `TRUNCATE TABLE "${schema}"."AuditLog", "${schema}"."Mailbox", "${schema}"."Order", "${schema}"."User" RESTART IDENTITY CASCADE`,
    ),
  );
}
