import { requireUser } from "@/lib/session";
import Link from "next/link";
import { DashboardBillingCard } from "@/components/dashboard-billing-card";
import { getServerUiText } from "@/lib/server-ui-text";
import { getUsageQuota } from "@/lib/usage-quota";
import { isPaidPlan } from "@/lib/billing-plans";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const user = await requireUser();
  const requestedPlan = (await searchParams).plan;
  const [{ language, text }, quota] = await Promise.all([getServerUiText(), getUsageQuota(user.id)]);
  const t = (km: string, en: string) => (language === "km" ? km : en);

  return (
    <div className="space-y-6">
      <div className="kh-page-hero">
        <p className="text-sm font-semibold text-leaf">{t("ម៉ោងប្រើប្រាស់ និងតម្លៃ", "Usage and pricing")}</p>
        <h1 className="text-3xl font-bold text-ink">{text.billing}</h1>
        <p className="mt-2 text-sm text-slate-500">
          {t("ពិនិត្យម៉ោងប្រើប្រាស់ប្រចាំខែ ផ្លាស់ប្ដូរគម្រោង ឬបង់ប្រាក់។", "Check your monthly usage, change plans, or make a payment.")}
        </p>
      </div>
      {user.isAdmin ? (
        <Link href="/settings#manual-payments" className="inline-flex min-h-11 items-center rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 font-bold text-emerald-800">
          {t("គ្រប់គ្រងការបង់ប្រាក់តាមអ៊ីមែល", "Manage payments by email")}
        </Link>
      ) : null}
      <DashboardBillingCard
        initialPlan={isPaidPlan(requestedPlan) ? requestedPlan : undefined}
        quota={{
          ...quota,
          periodEnd: quota.periodEnd.toISOString(),
          manualPaymentCreatedAt: quota.manualPaymentCreatedAt?.toISOString() ?? null
        }}
        language={language}
        isAdmin={user.isAdmin}
      />
    </div>
  );
}
