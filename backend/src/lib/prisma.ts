import { PrismaClient } from '@prisma/client';

export function createPrisma(databaseUrl?: string): PrismaClient {
  return new PrismaClient({
    datasources: databaseUrl ? { db: { url: databaseUrl } } : undefined,
    log: ['warn'], // query errors are handled by the error middleware (avoids logging query context)
  });
}

export type { PrismaClient };
