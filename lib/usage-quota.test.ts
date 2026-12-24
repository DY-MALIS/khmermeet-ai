import assert from "node:assert/strict";
import { test } from "node:test";
import { planFor } from "./usage-quota";

const account = {
  id: "user-1",
  email: "someone@example.com",
  billing: {
    unlimitedAccess: false,
    stripeStatus: "active",
    stripeSubscriptionId: "sub-1",
    stripePlan: "starter",
    stripePeriodStart: new Date("2026-11-10T00:00:00.000Z"),
    stripePeriodEnd: new Date("2026-12-10T00:00:00.000Z"),
    manualPaymentId: null,
    manualPlan: "starter",
    manualPeriodStart: null,
    manualPeriodEnd: null,
    videoAddon: false
  }
};

test("paid audio allowance follows the Stripe billing period", () => {
  const current = planFor(account, new Date("2026-11-30T23:59:59.000Z"));
  assert.equal(current.name, "pro");
  assert.equal(current.limitSeconds, 5 * 60 * 60);
  assert.equal(current.periodEnd.toISOString(), "2026-12-10T00:00:00.000Z");
});

test("an approved manual QR payment grants the plan's combined hours for one month", () => {
  const manualAccount = {
    ...account,
    billing: {
      ...account.billing,
      stripeStatus: "inactive",
      stripeSubscriptionId: null,
      stripePeriodStart: null,
      stripePeriodEnd: null,
      manualPaymentId: "payment-1",
      manualPeriodStart: new Date("2026-11-19T00:00:00.000Z"),
      manualPeriodEnd: new Date("2026-12-19T00:00:00.000Z")
    }
  };
  const current = planFor(manualAccount, new Date("2026-11-30T00:00:00.000Z"));
  assert.equal(current.name, "pro");
  assert.equal(current.limitSeconds, 5 * 60 * 60);
  assert.match(current.periodKey, /^manual:payment-1:/);
});

test("paid tiers have one combined allowance covering recording, upload, and video", () => {
  for (const [plan, hours] of [["starter", 5], ["plus", 10], ["premium", 15]] as const) {
    const current = planFor({ ...account, billing: { ...account.billing, stripePlan: plan } }, new Date("2026-11-30T00:00:00.000Z"));
    assert.equal(current.planId, plan);
    assert.equal(current.limitSeconds, hours * 3600);
  }
});

test("video meetings are blocked without the add-on, even on a paid plan", () => {
  const current = planFor(account, new Date("2026-11-30T00:00:00.000Z"));
  assert.equal(current.videoAddon, false);
  assert.equal(current.videoCapSeconds, 0);
});

test("the video add-on unlocks up to 4 hours of the plan's own total for video, on a paid plan only", () => {
  const withAddon = planFor({ ...account, billing: { ...account.billing, videoAddon: true } }, new Date("2026-11-30T00:00:00.000Z"));
  assert.equal(withAddon.videoAddon, true);
  assert.equal(withAddon.videoCapSeconds, 4 * 3600);

  // The add-on flag alone does nothing for a free account - it only
  // activates alongside an active paid period (Stripe or manual).
  const freeWithFlag = planFor({
    ...account,
    billing: { ...account.billing, stripeStatus: "inactive", stripeSubscriptionId: null, stripePeriodStart: null, stripePeriodEnd: null, videoAddon: true }
  }, new Date("2026-11-30T00:00:00.000Z"));
  assert.equal(freeWithFlag.name, "free");
  assert.equal(freeWithFlag.videoAddon, false);
  assert.equal(freeWithFlag.videoCapSeconds, 0);
});

test("expired or unpaid subscriptions use the free UTC calendar month with no video allowance", () => {
  for (const candidate of [account, { ...account, billing: { ...account.billing, stripeStatus: "past_due" } }]) {
    const date = candidate.billing.stripeStatus === "past_due"
      ? new Date("2026-11-20T00:00:00.000Z")
      : new Date("2026-12-10T00:00:00.000Z");
    const current = planFor(candidate, date);
    assert.equal(current.name, "free");
    assert.equal(current.limitSeconds, 20 * 60);
    assert.equal(current.videoCapSeconds, 0);
    assert.equal(current.periodKey, `free:${date.toISOString().slice(0, 7)}`);
  }
});

test("only the specified email has one hour of free upload allowance, and still no video", () => {
  const date = new Date("2026-12-22T00:00:00.000Z");
  const special = planFor({ ...account, email: " Vibol012@GMAIL.com " }, date);
  const other = planFor({ ...account, email: "other@gmail.com" }, date);
  assert.equal(special.name, "free");
  assert.equal(special.limitSeconds, 60 * 60);
  assert.equal(special.videoCapSeconds, 0);
  assert.equal(other.limitSeconds, 20 * 60);
});
