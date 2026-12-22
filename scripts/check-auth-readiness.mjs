// Read-only check. Run with: node --env-file=.env scripts/check-auth-readiness.mjs
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const required = ['DATABASE_URL', 'DIRECT_URL', 'BETTER_AUTH_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'NEXTAUTH_URL'];
for (const name of required) {
  console.log(`${name}: ${process.env[name]?.trim() ? 'configured' : 'missing'}`);
}
const googleId = process.env.GOOGLE_CLIENT_ID?.trim() || '';
console.log(`Google client ID format: ${googleId.endsWith('.apps.googleusercontent.com') ? 'plausible' : 'invalid or placeholder'}`);
if (!googleId.endsWith('.apps.googleusercontent.com')) process.exitCode = 1;

try {
  const tables = await prisma.$queryRaw`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name IN ('User', 'Session', 'Account', 'Verification', 'Meeting')
    ORDER BY table_name
  `;
  console.log(`Tables: ${tables.map(({ table_name }) => table_name).join(', ') || 'none'}`);
  if (tables.some(({ table_name }) => table_name === 'User')) {
    console.log(`Users: ${await prisma.user.count()}`);
    const verified = await prisma.user.count({ where: { emailVerified: true } });
    console.log(`Email-verified users: ${verified}`);
  }
  if (tables.some(({ table_name }) => table_name === 'Meeting')) {
    console.log(`Meetings: ${await prisma.meeting.count()}`);
    const orphaned = await prisma.$queryRaw`
      SELECT count(*)::int AS count FROM "Meeting" m
      LEFT JOIN "User" u ON u.id = m."createdById"
      WHERE u.id IS NULL
    `;
    console.log(`Meetings without a matching owner: ${orphaned[0]?.count ?? 'unknown'}`);
  }
  for (const name of ['Session', 'Account']) {
    if (tables.some(({ table_name }) => table_name === name)) {
      const count = name === 'Session' ? await prisma.session.count() : await prisma.account.count();
      console.log(`${name} rows: ${count}`);
    }
  }
  if (tables.some(({ table_name }) => table_name === 'Account')) {
    console.log(`Google account rows: ${await prisma.account.count({ where: { providerId: 'google' } })}`);
  }
} catch (error) {
  console.log(`Database check failed: ${error?.code || error?.name || 'unknown error'}`);
  const detail = String(error?.message || '')
    .replace(/\b(?:postgres(?:ql)?):\/\/\S+/gi, '[redacted connection]')
    .replace(/`[^`]+`/g, '[redacted value]')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(-2)
    .join(' ');
  if (detail) console.log(`Reason: ${detail}`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
