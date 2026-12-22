import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  Bot,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Languages,
  ListChecks,
  MessageCircle,
  Mic2,
  ShieldCheck,
  Sparkles,
  Video
} from "lucide-react";
import { LanguageSwitcher } from "@/components/language-switcher";
import { getOptionalUser } from "@/lib/session";
import { getServerUiText } from "@/lib/server-ui-text";
import { SUPPORT_TELEGRAM_URL } from "@/lib/support-contact";
import { BILLING_PLANS, FREE_SECONDS } from "@/lib/billing-plans";

export default async function HomePage() {
  const user = await getOptionalUser().catch(() => null);
  const { language } = await getServerUiText();
  const km = language === "km";
  const t = (kmText: string, enText: string) => (km ? kmText : enText);
  // Always the homepage, signed in or not - a signed-in visitor just gets
  // "Open app" instead of "Sign in" on every call-to-action here.
  const primaryHref = user ? "/dashboard" : "/login";
  const primaryLabel = t("បើកកម្មវិធី", "Open app");
  const signInLabel = user ? primaryLabel : t("ចូលប្រើប្រាស់", "Sign in");

  const features = [
    {
      icon: Mic2,
      title: t("ថតកិច្ចប្រជុំ ជាមួយឈ្មោះអ្នកនិយាយ", "Record meetings with speaker names"),
      detail: t("ថតសំឡេងឬវីដេអូដោយផ្ទាល់ ឬអាប់ឡូដឯកសារ ហើយដឹងច្បាស់ថានរណានិយាយអ្វីពេលណា។", "Record live or upload a file, and know exactly who said what and when.")
    },
    {
      icon: Languages,
      title: t("បំលែងសំឡេងជាអត្ថបទ ខ្មែរ និងអង់គ្លេស", "Transcribe Khmer and English speech"),
      detail: t("គាំទ្រការសន្ទនាលាយគ្នារវាងភាសាខ្មែរ និងអង់គ្លេសក្នុងកិច្ចប្រជុំតែមួយ។", "Handles mixed Khmer/English conversation in the same meeting.")
    },
    {
      icon: Bot,
      title: t("សង្ខេបដោយ AI និងសួរសំណួរបន្ថែម", "AI summaries you can ask follow-ups"),
      detail: t("ទទួលបានសេចក្ដីសង្ខេប ការសម្រេចចិត្ត និងអាចសួរជំនួយការ AI អំពីកិច្ចប្រជុំបន្ថែមទៀត។", "Get a summary and decisions, then ask the AI assistant anything else about the meeting.")
    },
    {
      icon: ListChecks,
      title: t("តាមដានកិច្ចការ និងកាលកំណត់", "Track action items and deadlines"),
      detail: t("កិច្ចការត្រូវបានស្រង់ចេញដោយស្វ័យប្រវត្តិ ជាមួយអ្នកទទួលខុសត្រូវ និងថ្ងៃកំណត់។", "Action items are extracted automatically with an assignee and a deadline.")
    },
    {
      icon: FileText,
      title: t("បកប្រែអត្ថបទប្រជុំភ្លាមៗ", "Translate the transcript instantly"),
      detail: t("ប្ដូររវាងខ្មែរ និងអង់គ្លេសសម្រាប់អត្ថបទប្រជុំ ឬសេចក្ដីសង្ខេបបានគ្រប់ពេល។", "Switch the transcript or summary between Khmer and English anytime.")
    },
    {
      icon: FileSpreadsheet,
      title: t("នាំចេញជា Word, Excel, PowerPoint", "Export to Word, Excel, PowerPoint"),
      detail: t("យកកំណត់ត្រា និងកិច្ចការចេញជាឯកសារដែលអាចចែករំលែកបានភ្លាមៗ។", "Turn notes and tasks into shareable files in one click.")
    }
  ];

  const steps = [
    { label: t("ថត ឬអាប់ឡូដ", "Record or upload"), detail: t("ចាប់ផ្ដើមថតផ្ទាល់ ឬអាប់ឡូដឯកសារសំឡេង/វីដេអូចាស់។", "Start a live recording, or upload an existing audio/video file.") },
    { label: t("AI ដំណើរការ", "AI does the work"), detail: t("បំលែងជាអត្ថបទ សង្ខេប និងស្រង់ចេញកិច្ចការដោយស្វ័យប្រវត្តិ។", "Transcribes, summarizes, and extracts action items automatically.") },
    { label: t("ពិនិត្យ និងចែករំលែក", "Review and share"), detail: t("កែសម្រួល នាំចេញជាឯកសារ ឬចែករំលែកជាមួយក្រុម។", "Edit, export to a document, or share it with your team.") }
  ];

  const paidPlans = (["starter", "plus", "premium"] as const).map((id) => ({ id, ...BILLING_PLANS[id] }));
  const heroWaveform = [45, 70, 55, 90, 35, 60, 85, 50, 65, 40, 75, 55, 95, 45, 60, 80, 35, 65, 50, 70];

  return (
    <main className="min-h-screen overflow-x-hidden bg-[#f2fbf5] text-[#073f39]">
      <header className="border-b border-[#d7e9df] bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#047861] to-[#04ae77] text-white shadow-lg shadow-black/10">
              <Video className="h-5 w-5" />
            </span>
            <span className="text-xl font-black tracking-tight text-[#073f39]">
              KhmerMeet <span className="text-[#0bb37e]">AI</span>
            </span>
          </div>
          <div className="flex items-center gap-3">
            <LanguageSwitcher variant="auth" initialLanguage={language} />
            <Link href={primaryHref} className="kh-button-primary min-h-10 px-4 text-sm">
              {signInLabel}
              <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      <section className="px-5 pt-6 sm:pt-8">
        <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl text-white">
          <Image src="/login-khmermeet-hero.webp" alt="" fill priority sizes="(min-width: 1152px) 1152px, 100vw" className="object-cover" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#052e28]/95 via-[#052e28]/75 to-[#052e28]/20" aria-hidden="true" />

          <div className="relative px-6 py-16 sm:px-12 sm:py-24 lg:max-w-xl">
            <p className="text-sm font-bold uppercase tracking-[0.2em] text-[#f5cb3f]">
              {t("ជំនួយការប្រជុំដោយ AI", "AI meeting assistant")}
            </p>
            <h1 className="mt-4 text-4xl font-black leading-tight tracking-tight sm:text-5xl">
              {t("ប្រព័ន្ធជំនួយការ AI សម្រាប់កិច្ចប្រជុំឆ្លាតវៃ", "Your AI assistant for smarter meetings")}
            </h1>
            <p className="mt-6 text-lg leading-8 text-emerald-50/90">
              {t(
                "ថតកិច្ចប្រជុំ ផ្ទុកសំឡេង និងបំលែងការនិយាយជាខ្មែរ ឬអង់គ្លេសទៅជាកំណត់ត្រា សេចក្ដីសង្ខេប និងកិច្ចការមានរបៀប — ទាំងអស់ដោយ AI។",
                "Record meetings, upload audio, and turn Khmer or English speech into organized transcripts, summaries, and action items — all with AI."
              )}
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-4">
              <Link href={primaryHref} className="kh-button-primary min-h-14 px-7 text-base">
                {user ? primaryLabel : t("ចាប់ផ្ដើមប្រើប្រាស់ឥតគិតថ្លៃ", "Get started free")}
                <ArrowRight className="h-5 w-5" />
              </Link>
              <a href="#pricing" className="inline-flex min-h-14 items-center rounded-xl border border-white/30 px-6 text-base font-semibold text-white transition hover:border-white/60 hover:bg-white/10">
                {t("មើលគម្រោង និងតម្លៃ", "See plans and pricing")}
              </a>
            </div>
            <div className="mt-8 flex items-center gap-3 text-sm font-medium text-emerald-50/80">
              <ShieldCheck className="h-5 w-5 shrink-0 text-[#6be8c3]" />
              {t("ចូលប្រើប្រាស់ដោយសុវត្ថិភាព និងការពារទិន្នន័យ", "Secure sign-in and protected meeting data")}
            </div>
          </div>

          <div className="relative mx-6 mb-6 max-w-xs rounded-2xl bg-white p-4 text-[#073f39] shadow-2xl sm:absolute sm:bottom-6 sm:right-6 sm:mx-0 sm:mb-0 sm:w-72">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-leaf/10 text-leaf">
                  <AudioLines className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-bold leading-none">{t("ជំនួយការប្រជុំ AI", "AI Meeting Assistant")}</p>
                  <p className="mt-1 text-xs text-slate-500">{t("សំឡេងទៅជាអត្ថបទ", "Speech to text")}</p>
                </div>
              </div>
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-leaf text-white">
                <Sparkles className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="mt-3 flex h-8 items-end gap-[2px]">
              {heroWaveform.map((height, index) => (
                <span key={index} className="w-full shrink-0 rounded-full bg-leaf/60" style={{ height: `${height}%` }} />
              ))}
            </div>
            <div className="mt-3 border-t border-slate-100 pt-3">
              <p className="text-xs font-bold uppercase tracking-wide text-leaf">{t("សេចក្ដីសង្ខេបដោយ AI", "AI summary")}</p>
              <p className="mt-1 text-xs leading-5 text-slate-600">
                {t("រៀបចំផែនការគម្រោងថ្មី និងបញ្ជាក់ការងារនៅថ្ងៃស្អែក។", "Plan the new project and confirm tomorrow's tasks.")}
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-16 sm:py-20">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-bold uppercase tracking-wide text-leaf">{t("មុខងារសំខាន់ៗ", "Key features")}</p>
          <h2 className="mt-2 text-3xl font-black text-[#073f39] sm:text-4xl">
            {t("អ្វីគ្រប់យ៉ាងដែលកិច្ចប្រជុំរបស់អ្នកត្រូវការ", "Everything your meetings need")}
          </h2>
        </div>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map(({ icon: Icon, title, detail }) => (
            <div key={title} className="kh-card p-6">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-leaf/10 text-leaf">
                <Icon className="h-6 w-6" />
              </span>
              <h3 className="mt-4 text-lg font-bold text-ink">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{detail}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-5xl px-5">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-bold uppercase tracking-wide text-leaf">{t("របៀបប្រើប្រាស់", "How it works")}</p>
            <h2 className="mt-2 text-3xl font-black text-[#073f39] sm:text-4xl">{t("ត្រឹមតែ ៣ជំហានប៉ុណ្ណោះ", "Just three steps")}</h2>
          </div>
          <div className="mt-10 grid gap-6 sm:grid-cols-3">
            {steps.map((step, index) => (
              <div key={step.label} className="relative rounded-2xl border border-[#d7e9df] bg-[#fbfdf9] p-6">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-[#087862] text-base font-black text-white">
                  {index + 1}
                </span>
                <h3 className="mt-4 text-lg font-bold text-ink">{step.label}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{step.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="pricing" className="scroll-mt-20 py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-5">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-bold uppercase tracking-wide text-leaf">{t("តម្លៃ", "Pricing")}</p>
            <h2 className="mt-2 text-3xl font-black text-[#073f39] sm:text-4xl">{t("ជ្រើសរើសគម្រោងដែលសមស្រប", "Choose the plan that fits")}</h2>
            <p className="mt-3 text-sm text-slate-500">
              {t("គ្រប់គម្រោងមានមុខងារ AI ដូចគ្នា។ តម្លៃខុសគ្នាតាមចំនួនម៉ោង Upload និង LiveKit។", "All plans include the same AI features. Prices differ by upload and LiveKit hours.")}
            </p>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-[#087862] bg-[#eef9f4] p-5 ring-2 ring-[#087862]/20">
              <span className="block font-bold">Free</span>
              <span className="mt-1 block text-3xl font-black">$0<span className="text-sm font-normal text-slate-500">{t("/ខែ", "/month")}</span></span>
              <span className="mt-4 block text-sm font-semibold">{t("Upload សំឡេង/វីដេអូ", "Audio/video upload")}: {FREE_SECONDS / 60} {t("នាទីនិយាយ", "spoken minutes")}</span>
              <span className="block text-sm font-semibold">{t("ប្រជុំផ្ទាល់ LiveKit", "LiveKit meetings")}: {FREE_SECONDS / 60} {t("នាទីប្រជុំ", "meeting minutes")}</span>
            </div>
            {paidPlans.map((plan) => (
              <div key={plan.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <span className="block font-bold">{plan.name}</span>
                <span className="mt-1 block text-3xl font-black">${plan.monthlyCents / 100}<span className="text-sm font-normal text-slate-500">{t("/ខែ", "/month")}</span></span>
                <span className="mt-4 block text-sm font-semibold">{t("Upload សំឡេង/វីដេអូ", "Audio/video upload")}: {plan.uploadSeconds / 3600} {t("ម៉ោងនិយាយ", "spoken hours")}</span>
                <span className="block text-sm font-semibold">{t("ប្រជុំផ្ទាល់ LiveKit", "LiveKit meetings")}: {plan.liveSeconds / 3600} {t("ម៉ោងប្រជុំ", "meeting hours")}</span>
              </div>
            ))}
          </div>
          <div className="mt-10 text-center">
            <Link href={primaryHref} className="kh-button-primary mx-auto min-h-14 w-fit px-7 text-base">
              {user ? primaryLabel : t("ចាប់ផ្ដើមដោយឥតគិតថ្លៃ", "Start for free")}
              <ArrowRight className="h-5 w-5" />
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-[#d7e9df] bg-white py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-4 px-5 text-center sm:flex-row sm:justify-between sm:text-left">
          <div className="flex items-center gap-2 text-sm font-bold text-[#073f39]">
            <CheckCircle2 className="h-4 w-4 text-leaf" />
            KhmerMeet AI
          </div>
          <a href={SUPPORT_TELEGRAM_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm font-semibold text-[#087862] underline underline-offset-2 hover:text-[#065d50]">
            <MessageCircle className="h-4 w-4" />
            {t("ទំនាក់ទំនងជំនួយ", "Contact support")} · Telegram @malis7171
          </a>
        </div>
      </footer>
    </main>
  );
}
