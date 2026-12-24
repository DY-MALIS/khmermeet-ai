"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check } from "lucide-react";
import { BILLING_PLANS, FREE_SECONDS, VIDEO_ADDON_MAX_PARTICIPANTS, VIDEO_ADDON_MONTHLY_CENTS, VIDEO_ADDON_SECONDS_CAP, type PaidPlan } from "@/lib/billing-plans";
import { includedPlanFeatures } from "@/lib/plan-features";
import { SUPPORT_TELEGRAM_URL } from "@/lib/support-contact";

type Quota = {
  plan: "free" | "pro" | "unlimited";
  planId: PaidPlan | "free" | "unlimited";
  billingMethod: "card" | "qr" | null;
  videoAddon: boolean;
  usedSeconds: number;
  limitSeconds: number | null;
  remainingSeconds: number | null;
  liveUsedSeconds: number;
  liveLimitSeconds: number | null;
  liveRemainingSeconds: number | null;
  periodEnd: string;
  manualPaymentStatus: string | null;
  manualPaymentCreatedAt: string | null;
  qrAvailable: boolean;
};

function Meter({ label, used, limit, language }: { label: string; used: number; limit: number | null; language: "km" | "en" }) {
  const remaining = limit === null ? null : Math.max(0, limit - used);
  const width = limit ? Math.min(100, used / limit * 100) : 0;
  return <div>
    <div className="flex justify-between gap-2 text-sm font-semibold"><span>{label}</span><span>{remaining === null ? "∞" : `${Math.floor(remaining / 60)} ${language === "km" ? "នាទីនៅសល់" : "min left"}`}</span></div>
    <p className="text-xs text-slate-500">{Math.ceil(used / 60)} / {limit === null ? "∞" : Math.ceil(limit / 60)} {language === "km" ? "នាទីបានប្រើ" : "minutes used"}</p>
    {limit !== null && <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(used, limit)} className="mt-1 h-2.5 overflow-hidden rounded-full bg-slate-200"><div className={`h-full ${remaining === 0 ? "bg-red-600" : remaining! <= 3600 ? "bg-amber-500" : "bg-[#087862]"}`} style={{ width: `${width}%` }} /></div>}
  </div>;
}

export function DashboardBillingCard({ quota, language, isAdmin = false, initialPlan }: { quota: Quota; language: "km" | "en"; isAdmin?: boolean; initialPlan?: PaidPlan }) {
  const router = useRouter();
  const [selected, setSelected] = useState<PaidPlan>(initialPlan ?? (quota.planId === "plus" || quota.planId === "premium" ? quota.planId : "starter"));
  const [wantsVideoAddon, setWantsVideoAddon] = useState(quota.videoAddon);
  const [showQr, setShowQr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const t = (km: string, en: string) => language === "km" ? km : en;
  const amount = BILLING_PLANS[selected].monthlyCents / 100 + (wantsVideoAddon ? VIDEO_ADDON_MONTHLY_CENTS / 100 : 0);
  const currentName = quota.planId === "free" ? "Free" : quota.planId === "unlimited" ? "Unlimited" : BILLING_PLANS[quota.planId].name;
  const pending = submitted || quota.manualPaymentStatus === "pending";
  const adminPreview = isAdmin && quota.plan === "unlimited";
  const canSelectPlan = quota.plan === "free" || adminPreview;
  const features = includedPlanFeatures(language);
  const showsVideoMeter = quota.plan === "unlimited" || quota.videoAddon;

  async function cardPayment(endpoint: "checkout" | "portal") {
    setBusy(true); setError("");
    setBusyLabel(endpoint === "checkout" ? t("កំពុងបើកទំព័រទូទាត់...", "Opening checkout...") : t("កំពុងបើកការគ្រប់គ្រងការបង់ប្រាក់...", "Opening billing portal..."));
    try {
      const response = await fetch(`/api/billing/${endpoint}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan: selected, videoAddon: wantsVideoAddon }) });
      const data = await response.json() as { url?: string; error?: string };
      if (!response.ok || !data.url) throw new Error(data.error || "Could not open billing.");
      window.location.assign(data.url);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not open billing."); setBusy(false); setBusyLabel(""); }
  }

  async function qrPayment() {
    setBusy(true); setError("");
    setBusyLabel(t("កំពុងផ្ញើសំណើសម្រាប់ពិនិត្យ...", "Submitting for review..."));
    try {
      const response = await fetch("/api/billing/manual/submit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan: selected, videoAddon: wantsVideoAddon }) });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || "Could not request review.");
      setSubmitted(true); setShowQr(false); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not request review."); }
    finally { setBusy(false); setBusyLabel(""); }
  }

  return <section className="rounded-[1.4rem] border border-[#cfe4da] bg-white p-5 shadow-lg shadow-[#073f39]/8">
    <p className="text-xs font-bold uppercase tracking-wide text-[#087862]">{t("ម៉ោងប្រើប្រាស់ និងតម្លៃ", "Usage and pricing")}</p>
    <h2 className="mt-1 text-xl font-black text-[#073f39]">{t("គម្រោងបច្ចុប្បន្ន", "Current plan")}: {currentName}{quota.videoAddon ? ` + ${t("វីដេអូបន្ថែម", "video add-on")}` : ""}</h2>
    <div className={`mt-4 grid gap-4 ${showsVideoMeter ? "sm:grid-cols-2" : ""}`}>
      <Meter label={t("ម៉ោងប្រើប្រាស់រួម (ថត + Upload + វីដេអូ)", "Combined hours (recording + upload + video)")} used={quota.usedSeconds} limit={quota.limitSeconds} language={language} />
      {showsVideoMeter ? <Meter label={t("ក្នុងនោះ · ប្រជុំវីដេអូ", "Of which · video meetings")} used={quota.liveUsedSeconds} limit={quota.liveLimitSeconds} language={language} /> : null}
    </div>
    <p className="mt-2 text-xs text-slate-500">{t("ម៉ោងគិតតាមរយៈពេលសំឡេងដែលផ្ញើទៅ AI ពិតប្រាកដ។ ប្រជុំវីដេអូកាត់ពីម៉ោងរួមតែមួយនេះ។ កំណត់ឡើងវិញ៖ ", "Hours count the actual audio duration sent to AI. Video meetings are drawn from this same combined total. Resets: ")}{new Date(quota.periodEnd).toLocaleDateString(language === "km" ? "km-KH" : "en-US")}</p>
    <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className={`rounded-xl border p-4 text-left ${quota.planId === "free" ? "border-[#087862] bg-[#eef9f4] ring-2 ring-[#087862]/20" : "border-slate-200"}`}>
        <span className="block font-bold">Free</span>
        <span className="block text-2xl font-black">$0<span className="text-sm font-normal text-slate-500">{t("/ខែ", "/month")}</span></span>
        <span className="mt-3 block text-sm font-semibold">{t("ថត + Upload", "Recording + upload")}: {FREE_SECONDS / 60} {t("នាទី/ខែ", "min/month")}</span>
        <span className="block text-sm font-semibold text-slate-500">{t("គ្មានប្រជុំវីដេអូ", "No video meetings")}</span>
        <span className="mt-4 block border-t border-[#d5e7e0] pt-3 text-xs font-bold uppercase tracking-wide text-[#087862]">{t("មុខងារដែលទទួលបាន", "Included features")}</span>
        <span className="mt-2 grid gap-2">
          {features.map((feature) => <span key={feature} className="flex items-start gap-2 text-sm leading-5"><Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#087862]" />{feature}</span>)}
        </span>
      </div>
      {(["starter", "plus", "premium"] as const).map((id) => {
        const plan = BILLING_PLANS[id];
        const highlighted = quota.planId === id || (canSelectPlan && selected === id);
        return <button key={id} type="button" disabled={!canSelectPlan} onClick={() => setSelected(id)} aria-pressed={canSelectPlan && selected === id} className={`rounded-xl border p-4 text-left disabled:cursor-default ${highlighted ? "border-[#087862] bg-[#eef9f4] ring-2 ring-[#087862]/20" : "border-slate-200 hover:border-[#087862]"}`}>
          <span className="block font-bold">{plan.name}</span>
          <span className="block text-2xl font-black">${plan.monthlyCents / 100}<span className="text-sm font-normal text-slate-500">{t("/ខែ", "/month")}</span></span>
          <span className="mt-3 block text-sm font-semibold">{t("ថត + Upload + វីដេអូ", "Recording + upload + video")}: {plan.totalSeconds / 3600} {t("ម៉ោង/ខែ", "h/month")}</span>
          <span className="mt-4 block border-t border-[#d5e7e0] pt-3 text-xs font-bold uppercase tracking-wide text-[#087862]">{t("មុខងារដែលទទួលបាន", "Included features")}</span>
          <span className="mt-2 grid gap-2">
            {features.map((feature) => <span key={feature} className="flex items-start gap-2 text-sm leading-5"><Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#087862]" />{feature}</span>)}
          </span>
        </button>;
      })}
    </div>
    {canSelectPlan ? (
      <label className="mt-4 flex items-start gap-3 rounded-xl border border-slate-200 p-4 text-sm has-[:checked]:border-[#087862] has-[:checked]:bg-[#eef9f4]">
        <input type="checkbox" className="mt-0.5 h-4 w-4" checked={wantsVideoAddon} onChange={(event) => setWantsVideoAddon(event.target.checked)} />
        <span>
          <span className="block font-bold">{t("បន្ថែមប្រជុំវីដេអូ", "Add video meetings")} (+${VIDEO_ADDON_MONTHLY_CENTS / 100}{t("/ខែ", "/month")})</span>
          <span className="block text-slate-500">{t(`អតិបរមា ${VIDEO_ADDON_SECONDS_CAP / 3600} ម៉ោង/ខែ និង ${VIDEO_ADDON_MAX_PARTICIPANTS} នាក់។ ម៉ោងនេះកាត់ពីម៉ោងរួមខាងលើ មិនមែនបន្ថែមម៉ោងថ្មីទេ។`, `Up to ${VIDEO_ADDON_SECONDS_CAP / 3600} hours/month and ${VIDEO_ADDON_MAX_PARTICIPANTS} people. These hours are drawn from the combined total above, not added on top of it.`)}</span>
        </span>
      </label>
    ) : null}
    <p className="mt-3 text-xs text-slate-500">{t("គ្រប់គម្រោងមានមុខងារ AI ដូចគ្នា។ តម្លៃខុសគ្នាតាមចំនួនម៉ោងសរុប។", "All plans include the same AI features. Prices differ by total hours.")}</p>
    {quota.plan === "pro" && <p className="mt-2 text-sm text-slate-600">{t("ចង់ប្ដូរគម្រោង ឬបន្ថែម/ដកវីដេអូបន្ថែម? សូមទាក់ទងយើងតាម Telegram។", "Want to change plans or add/remove the video add-on? Contact us on Telegram.")}</p>}
    {adminPreview && <p className="mt-3 text-sm text-slate-600">{t("ជ្រើសគម្រោងដើម្បីមើលជម្រើសបង់ប្រាក់។ បើបញ្ចប់ការបង់តាមកាត នឹងមានការគិតប្រាក់ប្រចាំខែ ប៉ុន្តែសិទ្ធិ Unlimited របស់អ្នកនៅដដែល។", "Choose a plan to view payment options. Completing card checkout starts a monthly charge; your Unlimited access stays active.")}</p>}
    {pending && <p className="mt-3 text-sm font-semibold text-amber-700">{t("សំណើបង់តាម QR កំពុងរង់ចាំការផ្ទៀងផ្ទាត់។", "Your QR payment is awaiting review.")}</p>}
    <div className="mt-4 flex flex-wrap gap-2">
      {quota.plan === "free" ? <>
        <button type="button" disabled={busy || pending || !quota.qrAvailable} onClick={() => setShowQr(true)} className="rounded-xl border border-[#087862] px-4 py-3 font-bold text-[#087862] disabled:opacity-50">{t(`បង់ $${amount} តាម QR`, `Pay $${amount} by QR`)}</button>
        <button type="button" disabled={busy} onClick={() => void cardPayment("checkout")} className="rounded-xl bg-[#087862] px-4 py-3 font-bold text-white disabled:opacity-50">{t(`បង់ $${amount} តាមកាត`, `Pay $${amount} by card`)}</button>
      </> : quota.plan === "pro" && quota.billingMethod === "card" && <button type="button" disabled={busy} onClick={() => void cardPayment("portal")} className="rounded-xl bg-[#087862] px-4 py-3 font-bold text-white disabled:opacity-50">{t("គ្រប់គ្រងការបង់ប្រាក់", "Manage billing")}</button>}
      {adminPreview && <>
        <button type="button" onClick={() => setShowQr(true)} className="rounded-xl border border-[#087862] px-4 py-3 font-bold text-[#087862]">{t(`មើល QR $${amount}`, `View QR $${amount}`)}</button>
        <button type="button" disabled={busy} onClick={() => void cardPayment("checkout")} className="rounded-xl bg-[#087862] px-4 py-3 font-bold text-white disabled:opacity-50">{t(`បង់ $${amount} តាមកាត`, `Pay $${amount} by card`)}</button>
        {quota.billingMethod === "card" && <button type="button" disabled={busy} onClick={() => void cardPayment("portal")} className="rounded-xl border border-slate-300 px-4 py-3 font-bold disabled:opacity-50">{t("គ្រប់គ្រងការបង់ប្រាក់", "Manage billing")}</button>}
      </>}
      <a href={SUPPORT_TELEGRAM_URL} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-slate-300 px-4 py-3 font-bold">Telegram · @malis7171</a>
    </div>
    {busy && busyLabel && <div className="mt-3" role="status" aria-live="polite">
      <p className="mb-1.5 text-sm font-semibold text-[#087862]">{busyLabel}</p>
      <div className="kh-progress-track"><span /></div>
    </div>}
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    {showQr && <div role="dialog" aria-modal="true" aria-labelledby="qr-title" className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/60 p-4"><div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl">
      <h3 id="qr-title" className="text-xl font-black">{adminPreview ? t(`មើល QR $${amount}`, `View QR $${amount}`) : t(`បង់ $${amount} តាម QR`, `Pay $${amount} by QR`)}</h3>
      <p className="mt-2 text-sm text-slate-600">{adminPreview ? t("QR នេះសម្រាប់មើលប៉ុណ្ណោះ។ គណនីនេះមានសិទ្ធិ Unlimited រួចហើយ មិនចាំបាច់បង់ ឬស្នើអនុម័តទេ។", "This QR is for reference only. This account already has Unlimited access; no payment or approval request is needed.") : t("សូមផ្ទៀងផ្ទាត់ចំនួនទឹកប្រាក់មុនស្កេន។ ការបង់ QR ត្រូវឲ្យអ្នកគ្រប់គ្រងផ្ទៀងផ្ទាត់ មុនបើកគម្រោង។", "Check the amount before scanning. QR payments need manual verification before access is enabled.")}</p>
      <Image src="/payment-qr-malis-dy.png" alt="MALIS DY payment QR" width={1258} height={1279} className="mx-auto mt-4 h-auto w-full max-w-sm" unoptimized />
      {busy && busyLabel && <div className="mt-4" role="status" aria-live="polite">
        <p className="mb-1.5 text-sm font-semibold text-[#087862]">{busyLabel}</p>
        <div className="kh-progress-track"><span /></div>
      </div>}
      <div className="mt-4 flex gap-2">{quota.plan === "free" && <button type="button" disabled={busy} onClick={() => void qrPayment()} className="flex-1 rounded-xl bg-[#087862] px-4 py-3 font-bold text-white disabled:opacity-50">{t("បានបង់រួច · ស្នើឲ្យពិនិត្យ", "I've paid · request review")}</button>}<button type="button" disabled={busy} onClick={() => setShowQr(false)} className="rounded-xl border px-4 py-3 disabled:opacity-50">{t("បិទ", "Close")}</button></div>
    </div></div>}
  </section>;
}
