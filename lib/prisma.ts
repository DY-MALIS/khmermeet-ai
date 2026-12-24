import { Prisma, PrismaClient } from "@prisma/client";

function databaseUrl() {
  const url = process.env.DATABASE_URL;
  if (!url || !process.env.VERCEL) return url;
  if (!url.includes("-pooler.") || !url.includes(".neon.tech")) return url;

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }

  parsed.searchParams.set("pgbouncer", "true");
  parsed.searchParams.set("connect_timeout", "10");
  return parsed.toString();
}

// Neon's free-tier compute suspends after a period of idle time; the first
// query against it (including Better Auth's own session lookup, which goes
// through this same client via prismaAdapter) can land mid wake-up and get
// "Server has closed the connection" (P1017) even though the very next
// attempt succeeds a moment later. Confirmed live: a user hit this on /tasks
// right after a migration had briefly exercised the connection. Retrying
// once is safe for reads (nothing to double-apply); writes are left alone
// since a dropped connection does not guarantee the command never reached
// the server.
const RETRYABLE_ERROR_CODES = new Set(["P1017", "P1001", "P1008", "P2024"]);
const RETRYABLE_READ_OPERATIONS = new Set([
  "findFirst", "findFirstOrThrow", "findUnique", "findUniqueOrThrow",
  "findMany", "count", "aggregate", "groupBy"
]);

function isRetryableConnectionError(error: unknown) {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return RETRYABLE_ERROR_CODES.has(error.code);
  }
  return error instanceof Error && /server has closed the connection|connection.*closed|econnreset/i.test(error.message);
}

function createPrismaClient() {
  const client = new PrismaClient({
    datasources: databaseUrl() ? { db: { url: databaseUrl() } } : undefined,
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"]
  });
  return client.$extends({
    query: {
      $allModels: {
        async $allOperations({ operation, args, query }) {
          try {
            return await query(args);
          } catch (error) {
            if (!RETRYABLE_READ_OPERATIONS.has(operation) || !isRetryableConnectionError(error)) throw error;
            await new Promise((resolve) => setTimeout(resolve, 200));
            return await query(args);
          }
        }
      }
    }
  });
}

const globalForPrisma = globalThis as unknown as { prisma?: ReturnType<typeof createPrismaClient> };

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
