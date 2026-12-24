import { prisma } from "@/lib/prisma";
import { refreshStripeSubscription } from "@/lib/billing";
import { BILLING_PLANS, FREE_SECONDS, VIDEO_ADDON_SECONDS_CAP, paidPlan } from "@/lib/billing-plans";

export type UsageKind = "upload" | "live";

type Account = {
  id: string;
  email: string;
  billing: {
    unlimitedAccess: boolean;
    stripeStatus: string;
    stripeSubscriptionId: string | null;
    stripePlan: string;
    stripePeriodStart: Date | null;
    stripePeriodEnd: Date | null;
    manualPaymentId: string | null;
    manualPlan: string;
    manualPeriodStart: Date | null;
    manualPeriodEnd: Date | null;
    videoAddon: boolean;
  } | null;
};

export class UsageLimitError extends Error {
  constructor() {
    super("Monthly usage limit reached. Choose a larger plan to continue.");
    this.name = "UsageLimitError";
  }
}

export class VideoAddonRequiredError extends Error {
  constructor() {
    super("Online video meetings need the video meetings add-on on a paid plan.");
    this.name = "VideoAddonRequiredError";
  }
}

// A paid plan now has one combined allowance (recording + upload + video)
// instead of separate upload/live pools. The video add-on does not add
// seconds on top of that total - it only unlocks spending up to
// VIDEO_ADDON_SECONDS_CAP of the existing total on video specifically, and
// only while billing.videoAddon is true for the account's current period.
export function planFor(account: Account, now: Date) {
  const billing = account.billing;
  const freeUploadSeconds = account.email.trim().toLowerCase() === "vibol012@gmail.com" ? 60 * 60 : FREE_SECONDS;
  const paid = billing?.stripeStatus === "active" &&
    Boolean(billing.stripeSubscriptionId && billing.stripePeriodStart && billing.stripePeriodEnd) &&
    billing.stripePeriodStart!.getTime() <= now.getTime() && billing.stripePeriodEnd!.getTime() > now.getTime();
  const manuallyPaid = Boolean(
    billing?.manualPaymentId && billing.manualPeriodStart && billing.manualPeriodEnd &&
    billing.manualPeriodStart.getTime() <= now.getTime() && billing.manualPeriodEnd.getTime() > now.getTime()
  );
  const videoAddon = Boolean(billing?.videoAddon) && (paid || manuallyPaid);
  return paid
    ? {
        name: "pro" as const,
        planId: paidPlan(billing!.stripePlan),
        periodKey: `pro:${billing!.stripeSubscriptionId}:${billing!.stripePeriodStart!.toISOString()}`,
        periodEnd: billing!.stripePeriodEnd!,
        limitSeconds: BILLING_PLANS[paidPlan(billing!.stripePlan)].totalSeconds,
        videoAddon,
        videoCapSeconds: videoAddon ? VIDEO_ADDON_SECONDS_CAP : 0
      }
    : manuallyPaid
      ? {
          name: "pro" as const,
          planId: paidPlan(billing!.manualPlan),
          periodKey: `manual:${billing!.manualPaymentId}:${billing!.manualPeriodStart!.toISOString()}`,
          periodEnd: billing!.manualPeriodEnd!,
          limitSeconds: BILLING_PLANS[paidPlan(billing!.manualPlan)].totalSeconds,
          videoAddon,
          videoCapSeconds: videoAddon ? VIDEO_ADDON_SECONDS_CAP : 0
        }
      : {
        name: "free" as const,
        planId: "free" as const,
        periodKey: `free:${now.toISOString().slice(0, 7)}`,
        periodEnd: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)),
        limitSeconds: freeUploadSeconds,
        videoAddon: false,
        videoCapSeconds: 0
      };
}

export async function getUsageQuota(userId: string) {
  await refreshStripeSubscription(userId);
  const account = await prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { billing: true } });
  const plan = planFor(account, new Date());
  const [combinedUsage, liveUsage, latestManualPayment] = await Promise.all([
    prisma.usageCharge.aggregate({
      where: { userId, periodKey: plan.periodKey },
      _sum: { seconds: true }
    }),
    prisma.usageCharge.aggregate({
      where: { userId, periodKey: plan.periodKey, kind: "live" },
      _sum: { seconds: true }
    }),
    prisma.manualPayment.findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" },
      select: { status: true, createdAt: true }
    })
  ]);
  const usedSeconds = combinedUsage._sum.seconds ?? 0;
  const liveUsedSeconds = liveUsage._sum.seconds ?? 0;
  const unlimited = Boolean(account.billing?.unlimitedAccess);
  const combinedRemaining = Math.max(0, plan.limitSeconds - usedSeconds);
  const liveCapRemaining = Math.max(0, plan.videoCapSeconds - liveUsedSeconds);
  return {
    plan: unlimited ? "unlimited" as const : plan.name,
    planId: unlimited ? "unlimited" as const : plan.planId,
    billingMethod: plan.name === "pro" ? plan.periodKey.startsWith("pro:") ? "card" as const : "qr" as const : null,
    videoAddon: plan.videoAddon,
    usedSeconds,
    limitSeconds: unlimited ? null : plan.limitSeconds,
    remainingSeconds: unlimited ? null : combinedRemaining,
    liveUsedSeconds,
    // The video allowance can never exceed either its own cap or whatever
    // is left of the combined pool - spending it is still spending the
    // one shared total.
    liveLimitSeconds: unlimited ? null : plan.videoCapSeconds,
    liveRemainingSeconds: unlimited ? null : Math.min(liveCapRemaining, combinedRemaining),
    periodEnd: plan.periodEnd,
    manualPaymentStatus: latestManualPayment?.status ?? null,
    manualPaymentCreatedAt: latestManualPayment?.createdAt ?? null,
    qrAvailable: true
  };
}

// Lock the account row so simultaneous uploads cannot each spend the same remaining minutes.
export async function chargeAudioUsage(userId: string, sourceKey: string, seconds: number, kind: UsageKind = "upload", refreshSubscription = true) {
  if (!Number.isSafeInteger(seconds) || seconds < 0 || seconds > 12 * 60 * 60) {
    throw new Error("A valid audio duration is required.");
  }
  if (refreshSubscription) await refreshStripeSubscription(userId);
  const exhausted = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
    const account = await tx.user.findUniqueOrThrow({ where: { id: userId }, include: { billing: true } });
    const plan = planFor(account, new Date());
    if (kind === "live" && !plan.videoAddon && !account.billing?.unlimitedAccess) {
      throw new VideoAddonRequiredError();
    }
    const existing = await tx.usageCharge.findUnique({ where: { sourceKey } });
    if (existing && existing.userId !== userId) {
      throw new Error("Audio usage belongs to another account.");
    }
    if (existing && existing.kind !== kind) throw new Error("Usage type cannot change.");
    if (existing && existing.periodKey !== plan.periodKey) return kind === "live";
    if (existing && existing.seconds >= seconds) return false;
    const additionalSeconds = seconds - (existing?.seconds ?? 0);
    let allowedSeconds = seconds;
    let atLimit = false;
    if (!account.billing?.unlimitedAccess) {
      const combinedTotal = await tx.usageCharge.aggregate({
        where: { userId, periodKey: plan.periodKey },
        _sum: { seconds: true }
      });
      const combinedAvailable = Math.max(0, plan.limitSeconds - (combinedTotal._sum.seconds ?? 0));
      let available = combinedAvailable;
      if (kind === "live") {
        const liveTotal = await tx.usageCharge.aggregate({
          where: { userId, periodKey: plan.periodKey, kind: "live" },
          _sum: { seconds: true }
        });
        const liveCapAvailable = Math.max(0, plan.videoCapSeconds - (liveTotal._sum.seconds ?? 0));
        available = Math.min(combinedAvailable, liveCapAvailable);
      }
      if (additionalSeconds > available) {
        if (kind === "upload") throw new UsageLimitError();
        allowedSeconds = (existing?.seconds ?? 0) + available;
        atLimit = true;
      }
    }
    if (existing) {
      await tx.usageCharge.update({ where: { id: existing.id }, data: { seconds: allowedSeconds } });
    } else {
      await tx.usageCharge.create({ data: { userId, sourceKey, periodKey: plan.periodKey, kind, seconds: allowedSeconds } });
    }
    return atLimit;
  });
  if (exhausted) throw new UsageLimitError();
}

export async function requireAudioAllowance(userId: string, kind: UsageKind = "upload") {
  const quota = await getUsageQuota(userId);
  if (kind === "live" && quota.plan !== "unlimited" && !quota.videoAddon) throw new VideoAddonRequiredError();
  const remaining = kind === "live" ? quota.liveRemainingSeconds : quota.remainingSeconds;
  if (remaining !== null && remaining <= 0) throw new UsageLimitError();
  return quota;
}
