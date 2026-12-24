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
import { BILLING_PLANS, FREE_SECONDS, VIDEO_ADDON_MAX_PARTICIPANTS, VIDEO_ADDON_MONTHLY_CENTS, VIDEO_ADDON_SECONDS_CAP } from "@/lib/billing-plans";
import { includedPlanFeatures } from "@/lib/plan-features";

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
  const planFeatures = includedPlanFeatures(language);
  const heroWaveform = [45, 70, 55, 90, 35, 60, 85, 50, 65, 40, 75, 55, 95, 45, 60, 80, 35, 65, 50, 70];

  return (
    <main className="min-h-screen overflow-x-hidden bg-[#f8faf7] text-[#123c35]">
      <header className="border-b border-[#e7eee9] bg-white/95">
        <div className="flex w-full flex-wrap items-center justify-between gap-4 px-5 py-4 sm:flex-nowrap lg:px-[clamp(2rem,5vw,8rem)]">
          <div className="flex w-full items-center gap-3 sm:w-auto">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#076b58] text-white">
              <Video className="h-5 w-5" />
            </span>
            <span className="text-lg font-black tracking-tight text-[#123c35] sm:text-xl">
              KhmerMeet <span className="text-[#0a9c74]">AI</span>
            </span>
          </div>
          <nav className="hidden items-center gap-8 text-sm font-semibold text-[#4d6960] lg:flex" aria-label={t("មាតិកាទំព័រ", "Page sections")}>
            <a href="#features" className="transition hover:text-[#087862]">{t("មុខងារ", "Features")}</a>
            <a href="#how-it-works" className="transition hover:text-[#087862]">{t("របៀបប្រើ", "How it works")}</a>
            <a href="#pricing" className="transition hover:text-[#087862]">{t("តម្លៃ", "Pricing")}</a>
          </nav>
          <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:gap-3">
            <details className="relative lg:hidden">
              <summary className="flex min-h-10 cursor-pointer list-none items-center rounded-xl border border-[#d2e3d9] px-3 text-sm font-bold" aria-label={t("បើកម៉ឺនុយ", "Open menu")}>☰</summary>
              <nav className="absolute right-0 top-12 z-30 flex min-w-44 flex-col gap-3 rounded-xl border border-[#d2e3d9] bg-white p-4 text-sm font-semibold shadow-xl" aria-label={t("ម៉ឺនុយ", "Menu") }>
                <a href="#features">{t("មុខងារ", "Features")}</a><a href="#how-it-works">{t("របៀបប្រើ", "How it works")}</a><a href="#pricing">{t("តម្លៃ", "Pricing")}</a>
                <Link href="/privacy">{t("ឯកជនភាព", "Privacy")}</Link><Link href="/terms">{t("លក្ខខណ្ឌ", "Terms")}</Link>
              </nav>
            </details>
            <LanguageSwitcher variant="auth" initialLanguage={language} />
            <Link href={primaryHref} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#087862] px-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#06624f] sm:px-5">
              <span>{signInLabel}</span>
              <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      <section className="w-full px-5 pb-14 pt-10 sm:pb-20 sm:pt-16 lg:flex lg:min-h-[min(680px,calc(100svh-76px))] lg:items-center lg:px-0 lg:py-6">
        <div className="grid w-full items-center gap-10 lg:grid-cols-2 lg:gap-0">
          <div className="max-w-2xl lg:ml-[clamp(2rem,6vw,9rem)] lg:mr-8 lg:max-w-[min(42vw,760px)] lg:py-8">
            <p className="inline-flex items-center gap-2 rounded-full border border-[#cce9dc] bg-[#e8f6ee] px-4 py-2 text-xs font-bold text-[#087862] sm:text-sm">
              <Sparkles className="h-4 w-4" />
              {t("ជំនួយការប្រជុំឆ្លាតវៃសម្រាប់ក្រុមការងារ", "A smarter meeting assistant for your team")}
            </p>
            <h1 className="mt-6 text-4xl font-black leading-[1.25] tracking-tight text-[#103d34] sm:text-5xl xl:text-[3rem] 2xl:text-[3.125rem]">
              {t("ពីការសន្ទនា ទៅជា", "Turn every conversation into")}{" "}
              <span className="text-[#078761]">{t("ការងារដែលច្បាស់លាស់", "clear next steps")}</span>
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-8 text-[#557169] sm:text-lg sm:leading-8">
              {t(
                "ថត ឬអាប់ឡូដកិច្ចប្រជុំជាភាសាខ្មែរ និងអង់គ្លេស។ KhmerMeet AI ជួយរៀបចំអត្ថបទ សេចក្ដីសង្ខេប និងកិច្ចការដែលត្រូវធ្វើនៅកន្លែងតែមួយ។",
                "Record or upload meetings in Khmer and English. KhmerMeet AI brings your transcript, summary, and action items together in one place."
              )}
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link href={primaryHref} className="inline-flex min-h-14 items-center justify-center gap-3 rounded-xl bg-[#087862] px-6 text-sm font-bold text-white shadow-lg shadow-[#087862]/15 transition hover:-translate-y-0.5 hover:bg-[#06624f] sm:text-base">
                {user ? primaryLabel : t("ចាប់ផ្ដើមប្រើឥតគិតថ្លៃ", "Get started free")}
                <ArrowRight className="h-5 w-5" />
              </Link>
              <a href="#how-it-works" className="inline-flex min-h-14 items-center justify-center rounded-xl border border-[#d2e3d9] bg-white px-6 text-sm font-bold text-[#174b3f] transition hover:border-[#087862] hover:bg-[#eef7f1] sm:text-base">
                {t("ស្វែងយល់ពីរបៀបប្រើ", "See how it works")}
              </a>
            </div>
            <div className="mt-7 flex items-center gap-3 text-sm font-medium text-[#60796f]">
              <ShieldCheck className="h-5 w-5 shrink-0 text-[#0b9a72]" />
              {t("ចូលប្រើដោយសុវត្ថិភាព និងរក្សាទុកទិន្នន័យកិច្ចប្រជុំ", "Secure sign-in and protected meeting data")}
            </div>
          </div>

          <div className="relative pb-12 sm:pr-5 lg:pb-0 lg:pr-0">
            <div className="relative h-[350px] overflow-hidden rounded-[1.75rem] bg-[#063f38] shadow-2xl shadow-[#164f3d]/15 sm:h-[490px] lg:h-[min(570px,calc(100svh-160px))] lg:min-h-[480px] lg:rounded-l-[2rem] lg:rounded-r-none">
              <Image src="/home-meeting-team.webp" alt={t("ក្រុមការងារកម្ពុជាកំពុងពិភាក្សាជុំវិញកុំព្យូទ័រ និងប្រជុំតាមវីដេអូ", "Cambodian colleagues discussing a meeting with a remote teammate on a laptop")} fill priority sizes="(min-width: 1024px) 55vw, 100vw" className="object-cover object-[center_20%]" />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#052e28]/55 via-transparent to-transparent" aria-hidden="true" />
              <div className="absolute right-5 top-5 rounded-full border border-white/35 bg-[#073f39]/85 px-4 py-2 text-xs font-bold text-white backdrop-blur-sm sm:right-7 sm:top-7">
                {t("ខ្មែរ + English • AI", "Khmer + English • AI")}
              </div>
            </div>
            <div className="absolute bottom-0 left-4 right-0 rounded-2xl border border-[#e0ece5] bg-white p-4 text-[#073f39] shadow-xl shadow-[#0a463a]/10 sm:left-auto sm:right-0 sm:w-72 lg:bottom-8 lg:right-8 xl:-left-10 xl:right-auto">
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
            <div className="mt-3 flex h-8 items-end gap-[2px] overflow-hidden" aria-hidden="true">
              {heroWaveform.map((height, index) => (
                <span key={index} className="min-w-0 flex-1 rounded-full bg-[#23ad8a]/60" style={{ height: `${height}%` }} />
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
        </div>
      </section>

      <section id="features" className="scroll-mt-16 border-t border-[#e7eee9] bg-white py-16 sm:py-24">
        <div className="mx-auto max-w-7xl px-5 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-sm font-bold text-[#0b9872]">{t("មុខងារសំខាន់ៗ", "WHAT YOU CAN DO")}</p>
          <h2 className="mt-3 text-3xl font-black leading-tight text-[#103d34] sm:text-4xl">
            {t("រាល់កិច្ចប្រជុំ មានលទ្ធផលច្បាស់លាស់", "Make every meeting count")}
          </h2>
          <p className="mt-4 text-base leading-8 text-[#60776e]">{t("ឧបករណ៍ដែលអ្នកត្រូវការ ចាប់ពីការថតរហូតដល់ការចែករំលែកលទ្ធផល។", "Everything you need, from the first recording to the final follow-up.")}</p>
        </div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map(({ icon: Icon, title, detail }, index) => (
            <div key={title} className="group rounded-2xl border border-[#e0eae3] bg-[#fbfdfb] p-6 transition hover:-translate-y-1 hover:border-[#b9dccc] hover:shadow-xl hover:shadow-[#103d34]/5 sm:p-7">
              <div className="flex items-start justify-between">
                <span className="grid h-12 w-12 place-items-center rounded-xl bg-[#e6f5ed] text-[#087862] transition group-hover:bg-[#087862] group-hover:text-white">
                  <Icon className="h-6 w-6" />
                </span>
                <span className="text-xs font-bold text-[#aac4b7]">0{index + 1}</span>
              </div>
              <h3 className="mt-6 text-lg font-bold leading-8 text-[#153d35]">{title}</h3>
              <p className="mt-2 text-sm leading-7 text-[#60776e]">{detail}</p>
            </div>
          ))}
        </div>
        </div>
      </section>

      <section id="how-it-works" className="scroll-mt-16 bg-[#073f39] py-16 text-white sm:py-24">
        <div className="mx-auto max-w-7xl px-5 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-bold text-[#73dfba]">{t("របៀបប្រើប្រាស់", "HOW IT WORKS")}</p>
            <h2 className="mt-3 text-3xl font-black leading-tight sm:text-4xl">{t("បីជំហាន ងាយស្រួលប្រើ", "From meeting to momentum in three steps")}</h2>
          </div>
          <div className="mt-12 grid gap-4 sm:grid-cols-3">
            {steps.map((step, index) => (
              <div key={step.label} className="relative rounded-2xl border border-white/15 bg-white/[0.06] p-7 backdrop-blur-sm">
                <span className="text-5xl font-black text-[#58c9a1]">
                  0{index + 1}
                </span>
                <h3 className="mt-6 text-lg font-bold">{step.label}</h3>
                <p className="mt-3 text-sm leading-7 text-[#c7e5d9]">{step.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="pricing" className="scroll-mt-16 py-16 sm:py-24">
        <div className="mx-auto max-w-7xl px-5 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-bold text-[#0b9872]">{t("គម្រោង និងតម្លៃ", "SIMPLE PRICING")}</p>
            <h2 className="mt-3 text-3xl font-black text-[#103d34] sm:text-4xl">{t("ចាប់ផ្ដើមដោយឥតគិតថ្លៃ", "Start free. Grow with your team.")}</h2>
            <p className="mt-4 text-sm leading-7 text-[#60776e]">
              {t("គ្រប់គម្រោងអាចប្រើមុខងារខាងក្រោមដូចគ្នា។ ម៉ោងប្រើប្រាស់ (ថតសំឡេង + Upload + ប្រជុំអនឡាញ) ខុសគ្នាតាមគម្រោង។", "Every plan includes the features listed below. Usage hours (recording + upload + online meetings) vary by plan.")}
            </p>
          </div>
          <div className="mt-11 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border-2 border-[#087862] bg-[#eaf7ef] p-6 shadow-lg shadow-[#087862]/10">
              <span className="inline-flex rounded-full bg-[#087862] px-3 py-1 text-xs font-bold text-white">{t("សម្រាប់ចាប់ផ្ដើម", "START HERE")}</span>
              <span className="mt-5 block text-lg font-bold">Free</span>
              <span className="mt-2 block text-4xl font-black">$0<span className="ml-1 text-sm font-normal text-[#60776e]">{t("/ខែ", "/month")}</span></span>
              <div className="my-5 h-px bg-[#cde5d7]" />
              <span className="block text-sm leading-7">{t("ថតសំឡេង + Upload", "Recording + upload")}: <strong>{FREE_SECONDS / 60} {t("នាទី/ខែ", "minutes/month")}</strong></span>
              <span className="block text-sm leading-7 text-[#60776e]">{t("គ្មានប្រជុំវីដេអូ", "No video meetings")}</span>
              <Link href={primaryHref} className="mt-6 inline-flex rounded-xl bg-[#087862] px-5 py-3 text-sm font-bold text-white">{t("ចាប់ផ្តើមឥតគិតថ្លៃ", "Start free")}</Link>
            </div>
            {paidPlans.map((plan) => (
              <div key={plan.id} className="rounded-2xl border border-[#deebe3] bg-white p-6 shadow-sm">
                <span className="mt-9 block text-lg font-bold xl:mt-10">{plan.name}</span>
                <span className="mt-2 block text-4xl font-black">${plan.monthlyCents / 100}<span className="ml-1 text-sm font-normal text-[#60776e]">{t("/ខែ", "/month")}</span></span>
                <div className="my-5 h-px bg-[#e3ede7]" />
                <span className="block text-sm leading-7">{t("ថតសំឡេង + Upload + វីដេអូ", "Recording + upload + video")}: <strong>{plan.totalSeconds / 3600} {t("ម៉ោង/ខែ", "hours/month")}</strong></span>
                <span className="block text-sm leading-7 text-[#60776e]">+ {t("វីដេអូបន្ថែម", "video add-on")} ${VIDEO_ADDON_MONTHLY_CENTS / 100}{t("/ខែ", "/mo")}: {t("អតិបរមា", "up to")} {VIDEO_ADDON_SECONDS_CAP / 3600}{t("ម៉ោង, ", "h, ")}{VIDEO_ADDON_MAX_PARTICIPANTS} {t("នាក់", "people")}</span>
                <Link href={user ? `/billing?plan=${plan.id}` : `/login?from=${encodeURIComponent(`/billing?plan=${plan.id}`)}`} className="mt-6 inline-flex rounded-xl bg-[#087862] px-5 py-3 text-sm font-bold text-white">{t("ជ្រើសគម្រោង", "Choose plan")}</Link>
              </div>
            ))}
          </div>
          <div className="mt-8 rounded-2xl border border-[#deebe3] bg-white p-6">
            <h3 className="font-bold text-[#087862]">{t("មុខងារដែលមានក្នុងគ្រប់គម្រោង", "Included with every plan")}</h3>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{planFeatures.map((feature) => <li key={feature} className="flex items-start gap-2 text-sm leading-6"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-[#087862]" />{feature}</li>)}</ul>
            <p className="mt-5 text-sm leading-6 text-[#60776e]">{t("ម៉ោងគិតតាមរយៈពេលសំឡេងដែលផ្ញើទៅ AI ពិតប្រាកដ (ថត, Upload ឬប្រជុំ)។ ប្រជុំវីដេអូត្រូវការគម្រោងបង់ប្រាក់ និងអាចបន្ថែមវីដេអូបន្ថែម ($5/ខែ) ដើម្បីប្រើបាន។ គម្រោងបង់ប្រាក់អាចបង់តាម KHQR ហើយត្រូវផ្ទៀងផ្ទាត់មុនបើកប្រើ។", "Hours are counted from the actual audio duration sent to AI (recording, upload, or meeting). Video meetings require a paid plan, and the video add-on ($5/month) to use. Paid plans support KHQR with manual verification before activation.")}</p>
            <p className="mt-2 text-sm"><Link className="text-[#087862] underline" href="/terms">{t("លក្ខខណ្ឌបង់ប្រាក់ និងសំណើសងប្រាក់", "Payment and refund terms")}</Link></p>
          </div>
          <div className="mt-10 text-center">
            <Link href={primaryHref} className="inline-flex min-h-14 items-center justify-center gap-3 rounded-xl bg-[#087862] px-7 text-base font-bold text-white shadow-lg shadow-[#087862]/15 transition hover:bg-[#06624f]">
              {user ? primaryLabel : t("ចាប់ផ្ដើមប្រើឥតគិតថ្លៃ", "Start for free")}
              <ArrowRight className="h-5 w-5" />
            </Link>
          </div>
        </div>
      </section>

      <footer className="relative overflow-hidden border-t border-[#e2ece5] bg-white pb-8 pt-28">
        <Image src="/login-angkor-footer.webp" alt="" width={2200} height={676} className="pointer-events-none absolute inset-x-0 top-0 mx-auto h-32 w-full object-cover object-top opacity-25" aria-hidden="true" />
        <div className="relative mx-auto flex max-w-7xl flex-col items-center gap-4 px-5 text-center sm:flex-row sm:justify-between sm:text-left lg:px-8">
          <div className="flex items-center gap-2 text-sm font-bold text-[#073f39]">
            <CheckCircle2 className="h-4 w-4 text-leaf" />
            KhmerMeet AI
          </div>
          <a href={SUPPORT_TELEGRAM_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm font-semibold text-[#087862] underline underline-offset-2 hover:text-[#065d50]">
            <MessageCircle className="h-4 w-4" />
            {t("ទំនាក់ទំនងជំនួយ", "Contact support")} · Telegram @malis7171
          </a>
          <div className="flex flex-wrap justify-center gap-4 text-sm sm:justify-end"><Link href="/privacy" className="underline">{t("គោលការណ៍ឯកជនភាព", "Privacy Policy")}</Link><Link href="/terms" className="underline">{t("លក្ខខណ្ឌប្រើប្រាស់", "Terms of Service")}</Link></div>
        </div>
      </footer>
    </main>
  );
}
