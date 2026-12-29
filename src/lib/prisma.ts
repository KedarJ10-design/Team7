import 'dotenv/config';
import path from 'path';
import { PrismaClient } from '../generated/prisma/client';
import { PrismaLibSql } from '@prisma/adapter-libsql';

const dbPath = path.resolve(process.cwd(), 'dev.db').replace(/\\/g, '/');
const url = process.env.DATABASE_URL && !process.env.DATABASE_URL.startsWith('file:')
  ? process.env.DATABASE_URL
  : `file:${dbPath}`;

const adapter = new PrismaLibSql({
  url,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

const globalForPrisma = globalThis as unknown as {
  basePrisma?: PrismaClient;
  prisma?: PrismaClient;
  v2SchemaReady?: boolean;
  v2SchemaPromise?: Promise<void>;
};

const basePrisma =
  globalForPrisma.basePrisma ||
  new PrismaClient({ adapter });

globalForPrisma.basePrisma = basePrisma;

/**
 * Strictly additive, idempotent v2 schema guard.
 * Ensures hosted v1 SQLite/Turso databases automatically gain the two new
 * defaulted v2 columns without modifying, overwriting, or deleting any existing rows.
 */
async function ensureV2AdditiveColumns(): Promise<void> {
  if (globalForPrisma.v2SchemaReady) return;
  if (!globalForPrisma.v2SchemaPromise) {
    globalForPrisma.v2SchemaPromise = (async () => {
      const checks: Array<{ table: string; column: string; ddl: string }> = [
        {
          table: 'TeamSettings',
          column: 'graceDays',
          ddl: 'ALTER TABLE "TeamSettings" ADD COLUMN "graceDays" INTEGER NOT NULL DEFAULT 3',
        },
        {
          table: 'MonthlySnapshot',
          column: 'isLocked',
          ddl: 'ALTER TABLE "MonthlySnapshot" ADD COLUMN "isLocked" BOOLEAN NOT NULL DEFAULT 1',
        },
      ];

      for (const { table, column, ddl } of checks) {
        const cols = await basePrisma.$queryRawUnsafe<Array<{ name?: string }>>(
          `PRAGMA table_info("${table}")`
        );
        if (!Array.isArray(cols) || cols.length === 0) continue;
        const exists = cols.some((c) => c.name === column);
        if (!exists) {
          try {
            await basePrisma.$executeRawUnsafe(ddl);
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            if (!/duplicate column name/i.test(msg)) {
              throw err;
            }
          }
        }
      }
      globalForPrisma.v2SchemaReady = true;
    })().catch((err) => {
      globalForPrisma.v2SchemaPromise = undefined;
      throw err;
    });
  }
  await globalForPrisma.v2SchemaPromise;
}

const extendedPrisma = basePrisma.$extends({
  query: {
    $allModels: {
      async $allOperations({ args, query }) {
        await ensureV2AdditiveColumns();
        return query(args);
      },
    },
  },
});

// Ensure additive columns are also checked before top-level interactive $transaction calls
const guardedPrisma = new Proxy(extendedPrisma, {
  get(target, prop, receiver) {
    if (prop === '$transaction') {
      return async (...txArgs: unknown[]) => {
        await ensureV2AdditiveColumns();
        return (target.$transaction as unknown as (...a: unknown[]) => unknown)(...txArgs);
      };
    }
    return Reflect.get(target, prop, receiver);
  },
}) as unknown as PrismaClient;

// Cache unconditionally on globalThis so warm serverless function instances reuse the client & adapter
export const prisma: PrismaClient = globalForPrisma.prisma || guardedPrisma;
globalForPrisma.prisma = prisma;
