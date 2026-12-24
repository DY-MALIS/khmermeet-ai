import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { stripeClient } from "@/lib/billing";
import { BILLING_PLANS, VIDEO_ADDON_MAX_PARTICIPANTS, VIDEO_ADDON_MONTHLY_CENTS, VIDEO_ADDON_SECONDS_CAP, isPaidPlan } from "@/lib/billing-plans";
import { getUsageQuota } from "@/lib/usage-quota";

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const body = await request.json().catch(() => ({}));
    const planId = body.plan;
    if (!isPaidPlan(planId)) return NextResponse.json({ error: "Choose a valid plan." }, { status: 400 });
    const plan = BILLING_PLANS[planId];
    const videoAddon = body.videoAddon === true;
    const quota = await getUsageQuota(user.id);
    // Admins can inspect and complete checkout while their Unlimited grant remains intact.
    if (quota.plan === "pro" || (quota.plan === "unlimited" && !user.isAdmin)) {
      return NextResponse.json({ error: "This account already has access." }, { status: 409 });
    }
    const stripe = stripeClient();
    const account = await prisma.billingAccount.findUnique({ where: { userId: user.id } });
    if (account?.stripeCustomerId && account.stripeSubscriptionId &&
      ["active", "past_due", "unpaid", "incomplete"].includes(account.stripeStatus)) {
      const portal = await stripe.billingPortal.sessions.create({
        customer: account.stripeCustomerId,
        return_url: `${process.env.NEXTAUTH_URL || "https://khmermeet-ai.vercel.app"}/settings`
      });
      return NextResponse.json({ url: portal.url });
    }
    let customerId = account?.stripeCustomerId;
    if (!customerId) {
      const customer = await stripe.customers.create({ email: user.email, name: user.name, metadata: { userId: user.id } });
      customerId = customer.id;
      await prisma.billingAccount.upsert({ where: { userId: user.id }, create: { userId: user.id, stripeCustomerId: customerId }, update: { stripeCustomerId: customerId } });
    }
    const prior = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 20 });
    if (prior.data.some((subscription) => subscription.status === "active" || subscription.status === "trialing")) {
      return NextResponse.json({ error: "A subscription is already active. Please refresh Settings or contact support if access has not updated." }, { status: 409 });
    }
    const baseUrl = process.env.NEXTAUTH_URL || "https://khmermeet-ai.vercel.app";
    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [{
      price_data: {
        currency: "usd",
        unit_amount: plan.monthlyCents as number,
        recurring: { interval: "month" as const },
        product_data: { name: `KhmerMeet ${plan.name}`, description: `${plan.totalSeconds / 3600} combined hours of recording, upload, and (with the video add-on) online meetings per month` }
      },
      quantity: 1
    }];
    if (videoAddon) {
      lineItems.push({
        price_data: {
          currency: "usd",
          unit_amount: VIDEO_ADDON_MONTHLY_CENTS,
          recurring: { interval: "month" as const },
          product_data: { name: "KhmerMeet video meetings add-on", description: `Up to ${VIDEO_ADDON_SECONDS_CAP / 3600} hours of online video meetings per month, up to ${VIDEO_ADDON_MAX_PARTICIPANTS} participants, drawn from the plan's own combined hours` }
        },
        quantity: 1
      });
    }
    const checkout = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      client_reference_id: user.id,
      line_items: lineItems,
      subscription_data: { metadata: { userId: user.id, plan: planId, videoAddon: videoAddon ? "true" : "false" } },
      success_url: `${baseUrl}/api/billing/checkout/complete?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/settings?checkout=cancelled`
    });
    return NextResponse.json({ url: checkout.url });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not start checkout." }, { status: 500 });
  }
}

