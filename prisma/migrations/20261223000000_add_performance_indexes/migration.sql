-- Meeting/Task/Decision list and ownership-join queries filtered on these
-- columns with no supporting index (Postgres does not auto-index foreign
-- keys the way MySQL does), so they degrade to sequential scans as tables
-- grow.
CREATE INDEX IF NOT EXISTS "Meeting_createdById_createdAt_idx" ON "Meeting"("createdById", "createdAt");
CREATE INDEX IF NOT EXISTS "Task_meetingId_idx" ON "Task"("meetingId");
CREATE INDEX IF NOT EXISTS "Decision_meetingId_idx" ON "Decision"("meetingId");

-- Lets refreshStripeSubscription skip the live Stripe network call when a
-- recent sync already ran, instead of refreshing on every quota check,
-- upload, and call join.
ALTER TABLE "BillingAccount" ADD COLUMN IF NOT EXISTS "stripeSyncedAt" TIMESTAMP(3);
