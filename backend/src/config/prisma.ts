import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

const configuredRuntimeUrl = process.env.RUNTIME_DATABASE_URL || process.env.DIRECT_URL || process.env.DATABASE_URL;
const runtimeDatabaseUrl = configuredRuntimeUrl && !configuredRuntimeUrl.includes('connection_limit=')
  ? `${configuredRuntimeUrl}${configuredRuntimeUrl.includes('?') ? '&' : '?'}connection_limit=3`
  : configuredRuntimeUrl;
const prisma = globalForPrisma.prisma ?? new PrismaClient(
  runtimeDatabaseUrl ? { datasources: { db: { url: runtimeDatabaseUrl } } } : undefined
);

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

export default prisma;
