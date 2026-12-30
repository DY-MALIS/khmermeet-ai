// A paid plan has one combined allowance that covers recording, upload,
// and (with the video add-on) online meetings together - there is no
// separate "upload" pool and "live" pool anymore.
export const BILLING_PLANS = {
  starter: { name: "Starter", monthlyCents: 1000, totalSeconds: 5 * 3600 },
  plus: { name: "Plus", monthlyCents: 1800, totalSeconds: 10 * 3600 },
  premium: { name: "Premium", monthlyCents: 2500, totalSeconds: 15 * 3600 }
} as const;

export type PaidPlan = keyof typeof BILLING_PLANS;
export const FREE_SECONDS = 20 * 60;

// Video meetings are an opt-in add-on on top of a paid plan, not a plan of
// their own: $5/month, capped at 4 hours and 100 participants, and that time
// is drawn from the same combined pool above - the add-on only raises how
// much of the plan's total a user is allowed to spend on video specifically,
// it never adds extra seconds beyond the plan's own total.
export const VIDEO_ADDON_MONTHLY_CENTS = 500;
export const VIDEO_ADDON_SECONDS_CAP = 4 * 3600;
export const VIDEO_ADDON_MAX_PARTICIPANTS = 100;

export function isPaidPlan(value: unknown): value is PaidPlan {
  return typeof value === "string" && Object.hasOwn(BILLING_PLANS, value);
}

export function paidPlan(value: unknown): PaidPlan {
  return isPaidPlan(value) ? value : "starter";
}
