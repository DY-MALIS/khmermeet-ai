// Accepts either the shared client or a $transaction callback's tx, so a
// caller already inside a transaction can log atomically with the change
// it describes (same commit, same rollback) instead of as a separate
// best-effort write after the fact. Typed structurally (just the one model
// this needs) rather than against PrismaClient/Prisma.TransactionClient
// directly - those generic types don't line up with the query-extended
// client exported from lib/prisma.ts, and this file has no reason to care
// about anything beyond billingAuditEvent.create existing.
type AuditClient = {
  billingAuditEvent: {
    create: (args: {
      data: { actorUserId: string; targetUserId: string; action: string; paymentId: string | null; plan: string | null };
    }) => Promise<unknown>;
  };
};

export async function logBillingAuditEvent(
  client: AuditClient,
  event: { actorUserId: string; targetUserId: string; action: string; paymentId?: string | null; plan?: string | null }
) {
  await client.billingAuditEvent.create({
    data: {
      actorUserId: event.actorUserId,
      targetUserId: event.targetUserId,
      action: event.action,
      paymentId: event.paymentId ?? null,
      plan: event.plan ?? null
    }
  });
}
