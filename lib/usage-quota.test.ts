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
    manualPeriodEnd: null
  }
};

test("paid audio allowance follows the Stripe billing period", () => {
  const current = planFor(account, new Date("2026-11-30T23:59:59.000Z"));
  assert.equal(current.name, "pro");
  assert.equal(current.limitSeconds, 10 * 60 * 60);
  assert.equal(current.liveLimitSeconds, 2 * 60 * 60);
  assert.equal(current.periodEnd.toISOString(), "2026-12-10T00:00:00.000Z");
});

test("an approved manual QR payment grants ten hours for one month", () => {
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
  assert.equal(current.limitSeconds, 10 * 60 * 60);
  assert.equal(current.liveLimitSeconds, 2 * 60 * 60);
  assert.match(current.periodKey, /^manual:payment-1:/);
});

test("paid tiers have separate upload and LiveKit allowances", () => {
  for (const [plan, upload, live] of [["starter", 10, 2], ["plus", 15, 6], ["premium", 20, 10]] as const) {
    const current = planFor({ ...account, billing: { ...account.billing, stripePlan: plan } }, new Date("2026-11-30T00:00:00.000Z"));
    assert.equal(current.planId, plan);
    assert.equal(current.limitSeconds, upload * 3600);
    assert.equal(current.liveLimitSeconds, live * 3600);
  }
});

test("expired or unpaid subscriptions use the free UTC calendar month", () => {
  for (const candidate of [account, { ...account, billing: { ...account.billing, stripeStatus: "past_due" } }]) {
    const date = candidate.billing.stripeStatus === "past_due"
      ? new Date("2026-11-20T00:00:00.000Z")
      : new Date("2026-12-10T00:00:00.000Z");
    const current = planFor(candidate, date);
    assert.equal(current.name, "free");
    assert.equal(current.limitSeconds, 20 * 60);
    assert.equal(current.periodKey, `free:${date.toISOString().slice(0, 7)}`);
  }
});

test("only the specified email has one hour of free upload allowance", () => {
  const date = new Date("2026-12-22T00:00:00.000Z");
  const special = planFor({ ...account, email: " Vibol012@GMAIL.com " }, date);
  const other = planFor({ ...account, email: "other@gmail.com" }, date);
  assert.equal(special.name, "free");
  assert.equal(special.limitSeconds, 60 * 60);
  assert.equal(special.liveLimitSeconds, 20 * 60);
  assert.equal(other.limitSeconds, 20 * 60);
});
