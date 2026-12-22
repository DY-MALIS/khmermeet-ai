import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, BarChart3, CheckCircle2, Clock, FileAudio, Mic, ListTodo, Video } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { EmptyState } from "@/components/ui";
import { PersonalAssistant } from "@/components/personal-assistant";
import { getServerUiText } from "@/lib/server-ui-text";
import { startOfTodayInCambodia, sumSpeakingTimeBySpeaker } from "@/lib/meeting-analytics";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type SpeakerGroup = { speakerName: string | null; _sum: { startMs: number | null; endMs: number | null } };

export default async function DashboardPage() {
  const user = await requireUser();
  const uiPromise = getServerUiText();
  // Dashboard numbers describe this account, including when an admin can view
  // other users' meetings elsewhere in the app.
  const meetingWhere = { createdById: user.id };
  const taskWhere = { meeting: meetingWhere };
  const today = startOfTodayInCambodia();
  // Start the transcript aggregate in parallel without making the main
  // dashboard wait for it to finish.
  const speakingTimePromise: Promise<SpeakerGroup[]> = prisma.meetingTranscriptSegment.groupBy({
    by: ["speakerName"],
    where: { ...taskWhere, speakerName: { not: null } },
    _sum: { startMs: true, endMs: true }
  }).catch(() => []);
  const dataPromise = Promise.all([
    prisma.meeting.count({ where: meetingWhere }),
    prisma.meeting.findMany({
      where: meetingWhere,
      select: { id: true, title: true, createdAt: true, _count: { select: { tasks: true } } },
      orderBy: { createdAt: "desc" },
      take: 5
    }),
    prisma.task.count({ where: taskWhere }),
    prisma.task.count({ where: { ...taskWhere, status: "completed" } }),
    prisma.task.count({ where: { ...taskWhere, status: { not: "completed" }, deadline: { lt: today } } }),
    prisma.task.findMany({
      where: { ...taskWhere, status: { not: "completed" } },
      select: { id: true, title: true, assigneeName: true, deadline: true },
      orderBy: { createdAt: "desc" },
      take: 6
    }),
    prisma.meeting.count({ where: { ...meetingWhere, AND: [{ summary: { not: null } }, { summary: { not: "" } }] } }),
    prisma.meeting.aggregate({ where: { ...meetingWhere, duration: { gt: 0 } }, _avg: { duration: true } })
  ])
    .then(([meetingCount, meetings, taskCount, completedCount, overdueCount, pendingTasks, summarizedCount, durationStats]) =>
      ({ meetingCount, meetings, taskCount, completedCount, overdueCount, pendingTasks, summarizedCount, durationStats, dbUnavailable: false }))
    .catch(() => ({ meetingCount: 0, meetings: [], taskCount: 0, completedCount: 0, overdueCount: 0, pendingTasks: [], summarizedCount: 0, durationStats: null, dbUnavailable: true }));
  const [{ language, text }, data] = await Promise.all([uiPromise, dataPromise]);
  const t = (km: string, en: string) => language === "km" ? km : en;
  const { meetingCount, meetings, taskCount, completedCount, overdueCount, pendingTasks, summarizedCount, durationStats, dbUnavailable } = data;
  const stats = [
    { label: text.totalMeetings, value: meetingCount, icon: FileAudio, tone: "bg-[#e0f5ed] text-[#087862]", accent: "bg-[#087862]" },
    { label: text.totalTasks, value: taskCount, icon: ListTodo, tone: "bg-[#e2f2ef] text-[#0b7a70]", accent: "bg-[#0b7a70]" },
    { label: text.completedStat, value: completedCount, icon: CheckCircle2, tone: "bg-[#e7f5e7] text-[#3e7e4b]", accent: "bg-[#3e7e4b]" },
    { label: text.overdueStat, value: overdueCount, icon: Clock, tone: "bg-[#fff2dc] text-[#9b690d]", accent: "bg-[#e5ad33]" }
  ];

  const completionRate = taskCount ? Math.round(completedCount / taskCount * 100) : null;
  const averageSeconds = durationStats?._avg.duration ?? null;
  const avgMeetingMinutes = averageSeconds === null ? null : Math.round(averageSeconds / 60);

  return (
    <div className="space-y-8">
      <header className="relative overflow-hidden rounded-[1.75rem] bg-gradient-to-r from-[#073f39] via-[#075b4e] to-[#0b8b6c] p-6 text-white shadow-xl shadow-[#073f39]/15 sm:p-8">
        <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-28 h-64 w-64 rounded-full border-[42px] border-white/5" />
        <div className="relative">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#f5cb3f]">{text.welcome}</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-white sm:text-4xl">{text.dashboardTitle}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-emerald-50/85">
            {t("ថតប្រជុំ ផ្ទុកសំឡេង និងបំលែងការនិយាយជាខ្មែរ ឬអង់គ្លេសទៅជាកំណត់ត្រាមានរបៀប។", "Record meetings, upload audio, and turn Khmer or English speech into organized notes.")}
          </p>
        </div>
      </header>
      <section aria-labelledby="dashboard-actions-title" className="space-y-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-[#087862]">{t("កន្លែងធ្វើការ", "Workspace")}</p>
          <h2 id="dashboard-actions-title" className="mt-1 text-xl font-black text-[#073f39] sm:text-2xl">{t("ចាប់ផ្ដើមការងារ", "Get started")}</h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Link href="/meetings/new" className="group rounded-[1.5rem] border border-[#d3e7df] bg-white p-6 shadow-sm shadow-[#073f39]/5 transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-[#073f39]/10">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#087862] text-white shadow-md shadow-[#087862]/20">
              <Mic className="h-6 w-6" />
            </span>
            <h3 className="mt-4 text-xl font-bold text-ink">{text.startMeetingRecording}</h3>
            <p className="mt-2 text-sm leading-6 text-slate-500">{text.dashboardRecordDescription}</p>
            <div className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-[#087862] transition group-hover:gap-3">
              {t("ចាប់ផ្ដើមថត", "Start recording")}
              <ArrowRight className="h-4 w-4" />
            </div>
          </Link>
          <Link href="/meetings/call" className="group rounded-[1.5rem] border border-[#d3e7df] bg-white p-6 shadow-sm shadow-[#073f39]/5 transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-[#073f39]/10">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#e1f3eb] text-[#087862]">
              <Video className="h-6 w-6" />
            </span>
            <h3 className="mt-4 text-xl font-bold text-ink">{text.openVideoMeeting}</h3>
            <p className="mt-2 text-sm leading-6 text-slate-500">{text.dashboardVideoDescription}</p>
            <div className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-[#087862] transition group-hover:gap-3">
              {t("បើកការហៅ", "Open call")}
              <ArrowRight className="h-4 w-4" />
            </div>
          </Link>
        </div>
      </section>
      {dbUnavailable ? (
        <div className="rounded-lg border border-saffron/30 bg-saffron/10 p-4 text-sm text-ink">
          {text.dashboardDbUnavailable}
        </div>
      ) : null}
      {!dbUnavailable ? <section aria-label={t("ស្ថិតិសង្ខេប", "Overview statistics")} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => (
          <div className="relative overflow-hidden rounded-[1.4rem] border border-[#dbe9df] bg-white p-5 shadow-sm shadow-[#073f39]/5 transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-[#073f39]/10" key={stat.label}>
            <div className={`absolute inset-x-0 top-0 h-1 ${stat.accent}`} />
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-slate-500">{stat.label}</p>
              <span className={`rounded-xl p-2 ${stat.tone}`}><stat.icon className="h-5 w-5" /></span>
            </div>
            <p className="mt-5 text-4xl font-bold tracking-tight text-[#073f39]">{stat.value}</p>
          </div>
        ))}
      </section> : null}
      {!dbUnavailable ? (
        <section className="overflow-hidden rounded-[1.5rem] border border-[#dbe9df] bg-white shadow-sm shadow-[#073f39]/5">
          <div className="border-b border-[#dbe9df] bg-[#f3faf5] px-5 py-4">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase text-leaf">{t("ទិន្នន័យសង្ខេប", "Insights")}</p>
              <h2 className="text-lg font-bold text-ink">{t("ទិន្នន័យកិច្ចប្រជុំ និងកិច្ចការ", "Meeting and task insights")}</h2>
            </div>
            <BarChart3 className="h-5 w-5 text-[#087862]" />
          </div>
          </div>
          <div className="grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-4">
            <AnalyticsTile label={t("កិច្ចប្រជុំមានសេចក្ដីសង្ខេប", "Meetings with summaries")} value={String(summarizedCount)} />
            <AnalyticsTile label={t("អត្រាបញ្ចប់កិច្ចការ", "Task completion rate")} value={completionRate !== null ? `${completionRate}%` : "-"} />
            <AnalyticsTile label={t("កិច្ចការមិនទាន់បញ្ចប់", "Pending tasks")} value={String(taskCount - completedCount)} />
            <AnalyticsTile label={t("រយៈពេលប្រជុំដែលបានថតជាមធ្យម", "Average recorded meeting time")} value={avgMeetingMinutes !== null ? `${avgMeetingMinutes} ${t("នាទី", "min")}` : "-"} />
          </div>
          <Suspense fallback={<p className="px-5 pb-5 text-sm text-slate-500">{t("កំពុងទាញទិន្នន័យពេលនិយាយ...", "Loading speaking time...")}</p>}>
            <DashboardSpeakingTime groupsPromise={speakingTimePromise} language={language} />
          </Suspense>
        </section>
      ) : null}
      {!dbUnavailable ? <PersonalAssistant /> : null}
      {!dbUnavailable ? <div className="grid gap-5 xl:grid-cols-2">
        <section className="overflow-hidden rounded-[1.5rem] border border-[#dbe9df] bg-white shadow-sm shadow-[#073f39]/5">
          <div className="border-b border-[#dbe9df] bg-[#f3faf5] px-5 py-4">
            <h2 className="text-lg font-bold">{text.recentMeetings}</h2>
          </div>
          <div className="p-5">
          {meetings.length ? (
            <div className="space-y-3">
              {meetings.map((meeting) => (
                <Link href={`/meetings/${meeting.id}`} key={meeting.id} className="group block rounded-xl border border-leaf/10 bg-white/65 p-3 transition hover:border-leaf/25 hover:bg-white/85 hover:shadow-sm">
                  <p className="break-words font-semibold text-ink group-hover:text-leaf">{meeting.title}</p>
                  <p className="text-sm text-slate-500">{meeting.createdAt.toLocaleDateString(language === "km" ? "km-KH" : "en-US", { timeZone: "Asia/Phnom_Penh" })} · {meeting._count.tasks} {text.tasksCount}</p>
                </Link>
              ))}
            </div>
          ) : <EmptyState title={text.noMeetingsYet} description={text.noMeetingsYetDescription} />}
          </div>
        </section>
        <section className="overflow-hidden rounded-[1.5rem] border border-[#dbe9df] bg-white shadow-sm shadow-[#073f39]/5">
          <div className="border-b border-[#dbe9df] bg-[#f3faf5] px-5 py-4">
            <h2 className="text-lg font-bold">{text.pendingTasks}</h2>
          </div>
          <div className="p-5">
          {pendingTasks.length ? (
            <div className="space-y-3">
              {pendingTasks.map((task) => (
                <div key={task.id} className="rounded-xl border border-sky/10 bg-white/65 p-3">
                  <p className="break-words font-semibold text-ink">{task.title}</p>
                  <p className="text-sm text-slate-500">{task.assigneeName ?? text.unassigned} · {task.deadline?.toLocaleDateString(language === "km" ? "km-KH" : "en-US", { timeZone: "UTC" }) ?? text.noDueDate}</p>
                </div>
              ))}
            </div>
          ) : <EmptyState title={text.noPendingTasks} description={text.noPendingTasksDescription} />}
          </div>
        </section>
      </div> : null}
    </div>
  );
}

function AnalyticsTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[#dbe9df] bg-white p-4 transition hover:-translate-y-0.5 hover:shadow-md">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-bold text-ink">{value}</p>
    </div>
  );
}

async function DashboardSpeakingTime({ groupsPromise, language }: { groupsPromise: Promise<SpeakerGroup[]>; language: "km" | "en" }) {
  const speakingTime = sumSpeakingTimeBySpeaker(await groupsPromise).slice(0, 5);
  if (!speakingTime.length) return null;
  const t = (km: string, en: string) => language === "km" ? km : en;
  const maxSeconds = speakingTime[0].seconds || 1;

  return (
    <div className="px-5 pb-5">
      <p className="mb-2 text-sm font-bold text-ink">{t("ពេលនិយាយតាមឈ្មោះ (ការថតតាមម៉ាស៊ីនមេ)", "Speaking time by named speaker (server recordings)")}</p>
      <div className="space-y-2">
        {speakingTime.map((speaker) => (
          <div key={speaker.name} className="flex items-center gap-3 rounded-xl border border-leaf/10 bg-white/70 px-3 py-2 shadow-sm">
            <span className="w-28 shrink-0 truncate text-xs text-slate-600">{speaker.name}</span>
            <div className="h-2 flex-1 rounded-full bg-slate-100">
              <div className="h-2 rounded-full bg-leaf" style={{ width: `${(speaker.seconds / maxSeconds) * 100}%` }} />
            </div>
            <span className="w-20 shrink-0 text-right text-xs text-slate-500">{speaker.seconds < 60 ? `${speaker.seconds} ${t("វិនាទី", "sec")}` : `${Math.round(speaker.seconds / 60)} ${t("នាទី", "min")}`}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
