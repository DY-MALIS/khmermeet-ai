import { PrismaClient } from "@prisma/client";

if (!process.env.DATABASE_URL) {
  if (process.env.VERCEL) throw new Error("DATABASE_URL is required to deploy the billing schema.");
  console.log("Skipping billing schema check without a database URL.");
  process.exit(0);
}

let databaseUrl = process.env.DATABASE_URL;
if (databaseUrl.includes("pooler.supabase.com")) {
  const parsed = new URL(databaseUrl);
  parsed.searchParams.set("pgbouncer", "true");
  parsed.searchParams.set("connection_limit", "1");
  parsed.searchParams.set("connect_timeout", "10");
  databaseUrl = parsed.toString();
}

const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
try {
  await prisma.$executeRawUnsafe('ALTER TABLE "BillingAccount" ADD COLUMN IF NOT EXISTS "stripeSyncedAt" TIMESTAMP(3)');
  console.log("BillingAccount.stripeSyncedAt is ready.");
} finally {
  await prisma.$disconnect();
}
