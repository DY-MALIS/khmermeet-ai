import Stripe from "stripe";
import { prisma } from "@/lib/prisma";
import { VIDEO_ADDON_MONTHLY_CENTS, paidPlan } from "@/lib/billing-plans";

export { FREE_SECONDS } from "@/lib/billing-plans";

// The webhook keeps BillingAccount in sync in near-real time already; this
// just bounds how often a hot path (quota check, upload, call join) pays for
// a live round trip to Stripe as a fallback for a missed webhook.
const STRIPE_SYNC_THROTTLE_MS = 5 * 60 * 1000;

export function stripeClient() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("Stripe is not configured.");
  return new Stripe(key);
}

export function subscriptionPeriod(subscription: Stripe.Subscription) {
  const item = subscription.items.data[0];
  return {
    start: item?.current_period_start ? new Date(item.current_period_start * 1000) : null,
    end: item?.current_period_end ? new Date(item.current_period_end * 1000) : null
  };
}

export async function syncStripeSubscription(subscription: Stripe.Subscription, expectedUserId?: string) {
  const metadataUserId = subscription.metadata.userId;
  const userId = expectedUserId || metadataUserId;
  if (expectedUserId && metadataUserId && metadataUserId !== expectedUserId) {
    throw new Error("Subscription belongs to another account.");
  }

  const customerId = typeof subscription.customer === "string"
    ? subscription.customer
    : subscription.customer.id;
  const account = userId
    ? await prisma.user.findUnique({ where: { id: userId }, include: { billing: true } })
    : await prisma.user.findFirst({
        where: { billing: { stripeCustomerId: customerId } },
        include: { billing: true }
      });
  if (!account || (account.billing?.stripeCustomerId && account.billing.stripeCustomerId !== customerId)) {
    throw new Error("Subscription account could not be verified.");
  }
  if (account.billing?.stripeSubscriptionId && account.billing.stripeSubscriptionId !== subscription.id &&
      subscription.status !== "active") return;

  const period = subscriptionPeriod(subscription);
  const stripePlan = paidPlan(subscription.metadata.plan);
  // Read the add-on off the subscription's actual line items, not the
  // metadata set at checkout time - that way a later change made directly
  // in the Stripe dashboard (adding/removing the add-on item) is reflected
  // on the next sync too, not just what checkout originally requested.
  const videoAddonItem = subscription.items.data.find(
    (item) => item.price.unit_amount === VIDEO_ADDON_MONTHLY_CENTS && item.price.recurring?.interval === "month"
  );
  await prisma.$transaction([
    prisma.billingAccount.upsert({
      where: { userId: account.id },
      create: {
        userId: account.id,
        stripeCustomerId: customerId,
        stripeSubscriptionId: subscription.id,
        stripeStatus: subscription.status,
        stripePlan,
        stripePeriodStart: period.start,
        stripePeriodEnd: period.end,
        stripeSyncedAt: new Date(),
        videoAddon: Boolean(videoAddonItem),
        stripeVideoAddonItemId: videoAddonItem?.id ?? null
      },
      update: {
        stripeCustomerId: customerId,
        stripeSubscriptionId: subscription.id,
        stripeStatus: subscription.status,
        stripePlan,
        stripePeriodStart: period.start,
        stripePeriodEnd: period.end,
        stripeSyncedAt: new Date(),
        videoAddon: Boolean(videoAddonItem),
        stripeVideoAddonItemId: videoAddonItem?.id ?? null
      }
    }),
    prisma.user.update({
      where: { id: account.id },
      data: { subscribed: subscription.status === "active" ? "TRUE" : "FALSE" }
    })
  ]);
}

export async function refreshStripeSubscription(userId: string) {
  const billing = await prisma.billingAccount.findUnique({ where: { userId } });
  if (!billing?.stripeSubscriptionId) return;
  if (billing.stripeSyncedAt && Date.now() - billing.stripeSyncedAt.getTime() < STRIPE_SYNC_THROTTLE_MS) return;
  try {
    const subscription = await stripeClient().subscriptions.retrieve(billing.stripeSubscriptionId);
    await syncStripeSubscription(subscription, userId);
  } catch (error) {
    console.error("Stripe subscription refresh failed", error);
  }
}
