import Link from "next/link";
import { Suspense } from "react";
import {
  ArrowRight, CalendarDays, CheckCircle2, Clock3, FileAudio2, FileText,
  ListTodo, Mic, UploadCloud, Video
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { meetingOwnerWhere, ownerWhere, requireUser } from "@/lib/session";
import { EmptyState } from "@/components/ui";
import { PersonalAssistant } from "@/components/personal-assistant";
import { getServerUiText } from "@/lib/server-ui-text";
import { startOfTodayInCambodia } from "@/lib/meeting-analytics";
import { formatMeetingDuration } from "@/lib/time-format";
import { localizedMeetingStatus } from "@/lib/localized-values";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const dayMs = 86_400_000;

export default async function DashboardPage() {
  const [user, ui] = await Promise.all([requireUser(), getServerUiText()]);
  const { language, text } = ui;
  const t = (km: string, en: string) => language === "km" ? km : en;
  return (
    <div className="space-y-6 pb-8">
      <header className="flex flex-col gap-4 rounded-[1.5rem] bg-[#073f39] p-5 text-white shadow-lg shadow-[#073f39]/10 sm:p-7 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-200">{text.welcome}, {user.name}</p>
          <h1 className="mt-2 text-2xl font-black sm:text-3xl">{text.dashboardTitle}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-emerald-50/80">
            {t("មើលការប្រជុំ ឯកសារសំឡេង និងកិច្ចការរបស់អ្នកនៅកន្លែងតែមួយ។", "Your meetings, recordings, and action items in one place.")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <QuickLink href="/meetings/new" icon={Mic} label={text.startMeetingRecording} primary />
          <QuickLink href="/upload" icon={UploadCloud} label={t("បញ្ចូលឯកសារថ្មី", "Upload a file")} />
          <QuickLink href="/meetings/call" icon={Video} label={text.openVideoMeeting} />
        </div>
      </header>
      <Suspense fallback={<DashboardContentLoading />}>
        <DashboardContent userId={user.id} ui={ui} />
      </Suspense>
    </div>
  );
}

async function DashboardContent({ userId, ui }: { userId: string; ui: Awaited<ReturnType<typeof getServerUiText>> }) {
  const { language, text } = ui;
  const t = (km: string, en: string) => language === "km" ? km : en;
  const meetingWhere = ownerWhere({ id: userId });
  const taskWhere = meetingOwnerWhere({ id: userId });
  const today = startOfTodayInCambodia();
  const weekStart = new Date(today.getTime() - 6 * dayMs - 7 * 3_600_000);

  const data = await Promise.all([
    prisma.meeting.count({ where: meetingWhere }),
    prisma.meeting.count({ where: { ...meetingWhere, audioUrl: { not: null } } }),
    prisma.meeting.count({ where: { ...meetingWhere, AND: [{ summary: { not: null } }, { summary: { not: "" } }] } }),
    prisma.meeting.findMany({
      where: meetingWhere,
      select: { id: true, title: true, createdAt: true, status: true, _count: { select: { tasks: true } } },
      orderBy: { createdAt: "desc" },
      take: 5
    }),
    prisma.meeting.findMany({
      where: { ...meetingWhere, audioUrl: { not: null } },
      select: { id: true, title: true, createdAt: true, duration: true },
      orderBy: { createdAt: "desc" },
      take: 4
    }),
    prisma.meeting.findMany({
      where: { ...meetingWhere, createdAt: { gte: weekStart } },
      select: { createdAt: true }
    }),
    prisma.task.groupBy({ by: ["status"], where: taskWhere, _count: { _all: true } }),
    prisma.task.count({ where: { ...taskWhere, status: { not: "completed" }, deadline: { lt: today } } }),
    prisma.task.findMany({
      where: { ...taskWhere, status: { not: "completed" } },
      select: { id: true, title: true, assigneeName: true, deadline: true, meeting: { select: { id: true, title: true } } },
      orderBy: [{ deadline: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
      take: 5
    })
  ])
    .then(([meetingCount, audioCount, summaryCount, recentMeetings, recentAudio, weekMeetings, taskGroups, overdueCount, nextTasks]) => ({
      meetingCount, audioCount, summaryCount, recentMeetings, recentAudio, weekMeetings, taskGroups, overdueCount, nextTasks, dbUnavailable: false
    }))
    .catch(() => ({
      meetingCount: 0, audioCount: 0, summaryCount: 0, recentMeetings: [], recentAudio: [], weekMeetings: [],
      taskGroups: [], overdueCount: 0, nextTasks: [], dbUnavailable: true
    }));

  const statusCount = (status: string) => data.taskGroups.find((group) => group.status === status)?._count._all ?? 0;
  const completedCount = statusCount("completed");
  const inProgressCount = statusCount("in_progress");
  const notStartedCount = statusCount("not_started");
  const taskCount = data.taskGroups.reduce((total, group) => total + group._count._all, 0);
  const openCount = taskCount - completedCount;
  const completionRate = taskCount ? Math.round(completedCount / taskCount * 100) : 0;
  const dayKey = (date: Date) => new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Phnom_Penh", year: "numeric", month: "2-digit", day: "2-digit"
  }).format(date);
  const activity = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today.getTime() - (6 - index) * dayMs);
    const key = dayKey(date);
    return {
      key,
      label: new Intl.DateTimeFormat(language === "km" ? "km-KH" : "en-US", {
        timeZone: "UTC", weekday: "short"
      }).format(date),
      count: data.weekMeetings.filter((meeting) => dayKey(meeting.createdAt) === key).length
    };
  });
  const maxActivity = Math.max(1, ...activity.map((day) => day.count));
  const weekCount = activity.reduce((total, day) => total + day.count, 0);
  const dateFormat = (date: Date) => date.toLocaleDateString(language === "km" ? "km-KH" : "en-US", {
    timeZone: "Asia/Phnom_Penh", day: "numeric", month: "short", year: "numeric"
  });

  return (
    <>
      {data.dbUnavailable ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-ink">{text.dashboardDbUnavailable}</div>
      ) : (
        <>
          <section aria-label={t("ស្ថិតិសំខាន់ៗ", "Key metrics")} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Metric href="/meetings" icon={CalendarDays} label={text.totalMeetings} value={data.meetingCount} hint={t("កិច្ចប្រជុំទាំងអស់", "All saved meetings")} />
            <Metric href="/meetings/new" icon={FileAudio2} label={t("ឯកសារសំឡេង", "Saved audio")} value={data.audioCount} hint={t("ប្រជុំដែលមានសំឡេង", "Meetings with audio")} />
            <Metric icon={ListTodo} label={t("កិច្ចការត្រូវធ្វើ", "Open tasks")} value={openCount} hint={t("រង់ចាំ និងកំពុងធ្វើ", "Pending and in progress")} />
            <Metric icon={Clock3} label={text.overdueStat} value={data.overdueCount} hint={t("ត្រូវការតាមដាន", "Needs attention")} alert={data.overdueCount > 0} />
          </section>

          <div className="grid gap-4 xl:grid-cols-[1.35fr_1fr]">
            <section className="rounded-[1.4rem] border border-[#dbe9df] bg-white p-5 shadow-sm sm:p-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-[#087862]">{t("សកម្មភាព", "Activity")}</p>
                  <h2 className="mt-1 text-xl font-bold text-ink">{t("កិច្ចប្រជុំក្នុង ៧ ថ្ងៃចុងក្រោយ", "Meetings in the last 7 days")}</h2>
                </div>
                <span className="rounded-xl bg-[#e5f5ec] px-3 py-2 text-xl font-black text-[#087862]">{weekCount}</span>
              </div>
              <div className="mt-6 grid h-44 grid-cols-7 items-end gap-2 border-b border-slate-200 pb-2 sm:gap-4">
                {activity.map((day) => (
                  <div key={day.key} className="flex h-full flex-col items-center justify-end gap-2">
                    <span className="text-xs font-bold text-slate-600">{day.count || ""}</span>
                    <div className="w-full max-w-12 rounded-t-lg bg-[#0b9274]" style={{ height: `${day.count ? Math.max(12, day.count / maxActivity * 112) : 5}px`, opacity: day.count ? 1 : 0.18 }} />
                    <span className="text-xs text-slate-500">{day.label}</span>
                  </div>
                ))}
              </div>
              <p className="mt-4 text-sm text-slate-500">{weekCount ? t("បង្ហាញតាមថ្ងៃដែលបានបង្កើតកិច្ចប្រជុំ។", "Based on when each meeting was created.") : t("មិនទាន់មានកិច្ចប្រជុំក្នុង ៧ ថ្ងៃចុងក្រោយទេ។", "No meetings in the last 7 days.")}</p>
            </section>

            <section className="rounded-[1.4rem] border border-[#dbe9df] bg-white p-5 shadow-sm sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-[#087862]">{t("ការតាមដាន", "Progress")}</p>
                  <h2 className="mt-1 text-xl font-bold text-ink">{t("វឌ្ឍនភាពកិច្ចការ", "Task progress")}</h2>
                </div>
                <span className="text-2xl font-black text-[#087862]">{completionRate}%</span>
              </div>
              <div className="mt-5 h-3 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-[#0b9274]" style={{ width: `${completionRate}%` }} />
              </div>
              <div className="mt-5 space-y-3">
                <ProgressRow label={text.completedStat} value={completedCount} color="bg-[#0b9274]" />
                <ProgressRow label={text.inProgress} value={inProgressCount} color="bg-[#65b8a4]" />
                <ProgressRow label={text.notStarted} value={notStartedCount} color="bg-[#d5e6dc]" />
              </div>
              <div className="mt-5 border-t border-slate-100 pt-4">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">{t("មានសេចក្ដីសង្ខេប", "Meetings summarized")}</span>
                  <span className="font-bold text-ink">{data.summaryCount} / {data.meetingCount}</span>
                </div>
                <Link href="/summaries" className="mt-3 inline-flex items-center gap-1 text-sm font-bold text-[#087862] hover:underline">{t("មើលសេចក្ដីសង្ខេប", "View summaries")} <ArrowRight className="h-4 w-4" /></Link>
              </div>
            </section>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <DashboardPanel title={text.recentMeetings} href="/meetings" action={t("មើលទាំងអស់", "View all")}>
              {data.recentMeetings.length ? (
                <div className="divide-y divide-slate-100">
                  {data.recentMeetings.map((meeting) => (
                    <Link key={meeting.id} href={`/transcripts/${meeting.id}`} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0 hover:text-[#087862]">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-[#087862]"><FileText className="h-5 w-5" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-ink">{meeting.title}</span>
                        <span className="text-xs text-slate-500">{dateFormat(meeting.createdAt)} · {meeting._count.tasks} {text.tasksCount}</span>
                      </span>
                      <span className="hidden rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-600 sm:inline">{localizedMeetingStatus(meeting.status, language)}</span>
                      <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                    </Link>
                  ))}
                </div>
              ) : <EmptyState title={text.noMeetingsYet} description={text.noMeetingsYetDescription} />}
            </DashboardPanel>
            <DashboardPanel title={t("កិច្ចការបន្ទាប់", "Next action items")}>
              {data.nextTasks.length ? (
                <div className="divide-y divide-slate-100">
                  {data.nextTasks.map((task) => {
                    const overdue = Boolean(task.deadline && task.deadline < today);
                    return (
                      <Link key={task.id} href={`/transcripts/${task.meeting.id}`} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                        <span className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl ${overdue ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-[#087862]"}`}><CheckCircle2 className="h-4 w-4" /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold text-ink">{task.title}</span>
                          <span className="block truncate text-xs text-slate-500">{task.meeting.title} · {task.assigneeName || text.unassigned}</span>
                        </span>
                        <span className={`shrink-0 text-xs font-semibold ${overdue ? "text-amber-700" : "text-slate-500"}`}>{task.deadline ? dateFormat(task.deadline) : text.noDueDate}</span>
                      </Link>
                    );
                  })}
                </div>
              ) : <EmptyState title={text.noPendingTasks} description={text.noPendingTasksDescription} />}
            </DashboardPanel>
          </div>

          <DashboardPanel title={t("សំឡេងថ្មីៗ", "Recent audio")} href="/meetings/new" action={t("មើលការថត", "View recordings")}>
            {data.recentAudio.length ? (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {data.recentAudio.map((meeting) => (
                  <Link key={meeting.id} href={`/transcripts/${meeting.id}`} className="rounded-xl border border-slate-100 bg-slate-50 p-4 transition hover:border-emerald-300 hover:bg-white">
                    <FileAudio2 className="h-5 w-5 text-[#087862]" />
                    <p className="mt-3 truncate font-semibold text-ink">{meeting.title}</p>
                    <p className="mt-1 text-xs text-slate-500">{dateFormat(meeting.createdAt)} · {formatMeetingDuration(meeting.duration)}</p>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-500">
                <span>{t("មិនទាន់មានឯកសារសំឡេងដែលបានរក្សាទុកទេ។", "No saved audio yet.")}</span>
                <Link href="/upload" className="font-bold text-[#087862] hover:underline">{t("បញ្ចូលឯកសារដំបូង", "Upload your first file")}</Link>
              </div>
            )}
          </DashboardPanel>
          <PersonalAssistant />
        </>
      )}
    </>
  );
}

function DashboardContentLoading() {
  return (
    <div role="status" aria-live="polite" className="space-y-4">
      <span className="sr-only">Loading dashboard data</span>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-hidden="true">
        {Array.from({ length: 4 }, (_, index) => <div key={index} className="h-32 animate-pulse rounded-2xl bg-white" />)}
      </div>
      <div className="h-56 animate-pulse rounded-2xl bg-white" aria-hidden="true" />
    </div>
  );
}

function QuickLink({ href, icon: Icon, label, primary = false }: { href: string; icon: typeof Mic; label: string; primary?: boolean }) {
  return <Link href={href} className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition ${primary ? "bg-white text-[#075548] hover:bg-emerald-50" : "border border-white/25 bg-white/10 text-white hover:bg-white/20"}`}><Icon className="h-4 w-4" />{label}</Link>;
}

function Metric({ href, icon: Icon, label, value, hint, alert = false }: { href?: string; icon: typeof Mic; label: string; value: number; hint: string; alert?: boolean }) {
  const content = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="text-sm font-semibold text-slate-600">{label}</span>
        <span className={`grid h-9 w-9 place-items-center rounded-xl ${alert ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-[#087862]"}`}><Icon className="h-5 w-5" /></span>
      </div>
      <p className="mt-3 text-4xl font-black tracking-tight text-ink">{value}</p>
      <p className="mt-1 flex items-center justify-between text-xs text-slate-500">{hint}{href ? <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" /> : null}</p>
    </>
  );
  if (!href) {
    return <div className="rounded-[1.35rem] border border-[#dbe9df] bg-white p-5 shadow-sm">{content}</div>;
  }
  return (
    <Link href={href} className="group rounded-[1.35rem] border border-[#dbe9df] bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-[#84c9b4] hover:shadow-md">
      {content}
    </Link>
  );
}

function ProgressRow({ label, value, color }: { label: string; value: number; color: string }) {
  return <div className="flex items-center gap-2 text-sm"><span className={`h-2.5 w-2.5 rounded-full ${color}`} /><span className="flex-1 text-slate-600">{label}</span><span className="font-bold text-ink">{value}</span></div>;
}

function DashboardPanel({ title, href, action, children }: { title: string; href?: string; action?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[1.4rem] border border-[#dbe9df] bg-white p-5 shadow-sm sm:p-6">
      <div className="mb-5 flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-ink">{title}</h2>
        {href ? <Link href={href} className="inline-flex shrink-0 items-center gap-1 text-sm font-bold text-[#087862] hover:underline">{action}<ArrowRight className="h-4 w-4" /></Link> : null}
      </div>
      {children}
    </section>
  );
}
