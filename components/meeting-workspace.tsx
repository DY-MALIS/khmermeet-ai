import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/action-button";
import { ErrorState } from "@/components/ui";
import { ExportButton } from "@/components/export-button";
import { MeetingTranscriptPanel } from "@/components/meeting-transcript-panel";
import { MeetingSummaryAgent } from "@/components/meeting-summary-agent";
import { SummaryDisplay } from "@/components/summary-display";
import { MeetingAskChat } from "@/components/meeting-ask-chat";
import { extractTasks, generateSummary, getMeetingById } from "@/lib/actions";
import { requireUser } from "@/lib/session";
import { getUsageQuota } from "@/lib/usage-quota";
import { formatMeetingDuration } from "@/lib/time-format";
import { hasUsableTranscript } from "@/lib/transcript-quality";
import { unfinishedAudioReviewRanges } from "@/lib/transcript-progress";
import { keepTrustedSpeakerLabels } from "@/lib/speaker-labels";
import { applyKnownSpeakerLabels, isPlaceholderParticipantName, normalizeTranscriptionLanguageMode } from "@/lib/storage";
import { AUDIO_PLAYER_ELEMENT_ID } from "@/lib/audio-player";
import { RecordedAudioPlayer } from "@/components/recorded-audio-player";
import { getServerUiText } from "@/lib/server-ui-text";
import type { UiTextKey } from "@/lib/ui-translations";
import { localizedPriority } from "@/lib/localized-values";

function meetingLoadErrorMessage(error: unknown, language: "km" | "en") {
  const t = (km: string, en: string) => language === "km" ? km : en;
  const code =
    typeof error === "object" && error && "code" in error && typeof error.code === "string"
      ? error.code
      : "";

  if (code === "P2022") {
    return t("មូលដ្ឋានទិន្នន័យខ្វះជួរឈរដែលប្រើសម្រាប់ប្រជុំ។ សូមដំណើរការការផ្លាស់ប្ដូរ Prisma ចុងក្រោយ។", "Database schema is missing a column used by meetings. Run the latest Prisma migration or paste prisma/supabase-setup.sql in Supabase SQL Editor.");
  }

  if (code === "P2021") {
    return t("មូលដ្ឋានទិន្នន័យខ្វះតារាង។ សូមដំណើរការការផ្លាស់ប្ដូរ Prisma។", "Database tables are missing. Run the Prisma migration or paste prisma/supabase-setup.sql in Supabase SQL Editor.");
  }

  if (code === "P1001") {
    return t("មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេមូលដ្ឋានទិន្នន័យបានទេ។ សូមពិនិត្យ DATABASE_URL និងស្ថានភាពគម្រោង Supabase រួចសាកល្បងម្ដងទៀត។", "Database server cannot be reached. Check DATABASE_URL and Supabase project status, then try again.");
  }

  return t("មូលដ្ឋានទិន្នន័យមិនអាចប្រើបាននៅពេលនេះ។ សូមពិនិត្យ DATABASE_URL និងស្ថានភាព Supabase រួចសាកល្បងម្ដងទៀត។", "Database is not available right now, so this meeting detail cannot load. Please check DATABASE_URL/Supabase status, then try again.");
}

// Rendered at both /meetings/[id] (reached from History) and
// /transcripts/[id] (reached from Transcripts) - same meeting, same content,
// just two entry points. Which one is active in the sidebar depends purely
// on which URL got you here (see components/sidebar-nav.tsx), not on
// anything this component decides.
export async function MeetingWorkspace({
  id,
  query
}: {
  id: string;
  query: { transcribe?: string };
}) {
  const { language, text } = await getServerUiText();
  const [user, meetingResult] = await Promise.all([
    requireUser(),
    getMeetingById(id)
      .then((meeting) => ({ meeting, error: "" }))
      .catch((error) => ({
        meeting: null,
        error: meetingLoadErrorMessage(error, language)
      }))
  ]);
  const remainingUploadSeconds = (await getUsageQuota(user.id)).remainingSeconds;
  const { meeting, error } = meetingResult;

  if (error) {
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <div>
          <p className="text-sm font-semibold text-leaf">{text.meetingDetail}</p>
          <h1 className="text-3xl font-bold text-ink">{text.cannotOpenMeeting}</h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            {text.meetingLoadFailed}
          </p>
        </div>
        <ErrorState message={error} />
        <div className="flex flex-wrap gap-2">
          <Link className="kh-button-primary" href="/meetings">
            {text.backToHistory}
          </Link>
          <Link className="kh-button-secondary" href="/dashboard">
            {text.backToDashboard}
          </Link>
        </div>
      </div>
    );
  }

  if (!meeting) notFound();

  const speakerNames = Array.from(
    new Set(
      [
        ...(meeting.speakerNames ?? []),
        ...meeting.transcriptSegments.map((segment) => segment.speakerName ?? "")
      ]
        .map((name) => name.trim())
        .filter((name) => !isPlaceholderParticipantName(name))
    )
  ).slice(0, 100);
  const labeledTranscript = keepTrustedSpeakerLabels(
    applyKnownSpeakerLabels(meeting.transcript ?? "", speakerNames), speakerNames
  );
  const transcriptIsUsable = hasUsableTranscript(labeledTranscript);
  const transcriptText = transcriptIsUsable ? labeledTranscript : "";
  const summaryText = transcriptIsUsable ? meeting.summary : null;
  const reviewRanges = meeting.audioUrl
    ? unfinishedAudioReviewRanges(meeting.audioChunks, meeting.duration)
    : [];

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-leaf">{text.meetingDetail}</p>
          <h1 className="break-words text-2xl font-bold text-ink sm:text-3xl">{meeting.title}</h1>
          <p className="mt-2 text-sm text-slate-500">
            {meeting.createdAt.toLocaleString()} - {formatMeetingDuration(meeting.duration)}
          </p>
        </div>
        <div className="grid gap-2 sm:flex sm:flex-wrap">
          <form action={generateSummary} className="min-w-0">
            <input type="hidden" name="id" value={meeting.id} />
            <ActionButton>{text.regenerateSummary}</ActionButton>
          </form>
          <form action={extractTasks} className="min-w-0">
            <input type="hidden" name="id" value={meeting.id} />
            <ActionButton className="kh-button-secondary">{text.extractTasksAgain}</ActionButton>
          </form>
        </div>
      </div>

      {meeting.audioUrl ? (
        <div className="kh-card p-4">
          <RecordedAudioPlayer audioId={AUDIO_PLAYER_ELEMENT_ID} src={meeting.audioUrl} />
        </div>
      ) : meeting.transcriptSegments.length ? (
        // Server Rec meetings: each participant recorded their own full
        // call as one continuous file (no single mixed track to show one
        // player for) - one player per person instead.
        <div className="kh-card space-y-3 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            {text.recordedAudioBySpeaker}
          </p>
          {meeting.transcriptSegments.map((segment) => (
            <RecordedAudioPlayer
              key={segment.id}
              label={segment.speakerName || segment.speakerIdentity}
              src={segment.audioUrl ?? ""}
            />
          ))}
        </div>
      ) : (
        <div className="kh-card border-saffron/30 bg-saffron/10 p-4 text-sm leading-6 text-ink">
          <p className="font-semibold">{text.noRecordedAudio}</p>
          <p className="mt-1 text-slate-600">
            {text.noRecordedAudioDescription}
          </p>
        </div>
      )}

      <MeetingAskChat meetingId={meeting.id} hasTranscript={transcriptIsUsable} hasAudio={Boolean(meeting.audioUrl)} />

      <div className="grid gap-6 xl:grid-cols-[1.15fr_.85fr]">
        <MeetingTranscriptPanel
          meetingId={meeting.id}
          title={meeting.title}
          audioUrl={meeting.audioUrl}
          initialTranscript={transcriptText}
          rawTranscript={labeledTranscript}
          transcriptIsUsable={transcriptIsUsable}
          hasUnfinishedTranscription={reviewRanges.length > 0 || meeting.transcriptSegments.some((segment) => Boolean(segment.audioUrl) && !segment.text.trim())}
          initialLanguageMode={normalizeTranscriptionLanguageMode(meeting.language)}
          reviewRanges={reviewRanges}
          speakerNames={speakerNames}
          autoStartTranscription={query.transcribe === "1" || query.transcribe === "true"}
          remainingUploadSeconds={remainingUploadSeconds}
          durationSeconds={meeting.duration || null}
        />

        <section className="space-y-6">
          <div className="kh-card p-5">
            <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-leaf">{text.summaryHighlights}</h2>
            {summaryText ? (
              <SummaryDisplay summary={summaryText} language={language} />
            ) : (
              <p className="text-sm text-slate-500">{text.noSummaryYet}</p>
            )}
          </div>
          <MeetingSummaryAgent meetingId={meeting.id} hasTranscript={transcriptIsUsable} />
        </section>
      </div>

      <section className="kh-card p-5">
        <h2 className="mb-4 text-lg font-bold">{text.exportFile}</h2>
        <ExportButton
          meetingId={meeting.id}
          title={meeting.title}
          transcript={transcriptText}
          summary={summaryText}
          tasks={meeting.tasks}
          language={normalizeTranscriptionLanguageMode(meeting.language)}
        />
      </section>

      {meeting.tasks.length ? (
        <section className="kh-card overflow-hidden">
          <div className="border-b border-slate-100 p-5">
            <h2 className="text-lg font-bold">{text.transcriptTools}</h2>
            <p className="mt-1 text-sm text-slate-500">
              {text.transcriptToolsDescription}
            </p>
          </div>
          <div className="space-y-5 p-5">
              <div className="overflow-x-auto rounded-lg border border-slate-100 bg-white">
              <div className="border-b border-slate-100 px-4 py-3">
                <h3 className="font-bold text-ink">{text.actionTasks}</h3>
              </div>
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">{text.task}</th>
                    <th className="px-4 py-3">{text.assignee}</th>
                    <th className="px-4 py-3">{text.deadline}</th>
                    <th className="px-4 py-3">{text.priority}</th>
                    <th className="px-4 py-3">{text.status}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {meeting.tasks.map((task) => (
                    <tr key={task.id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-ink">{task.title}</p>
                        <p className="mt-1 text-xs text-slate-500">{task.sourceText}</p>
                      </td>
                      <td className="px-4 py-3">{task.assigneeName ?? "-"}</td>
                      <td className="px-4 py-3">{task.deadline?.toLocaleDateString() ?? "-"}</td>
                      <td className="px-4 py-3">
                        <span className="kh-badge bg-sky/10 text-sky">{localizedPriority(task.priority, text)}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`kh-badge ${taskStatusBadgeTone(task)}`}>{taskStatusLabel(task, text)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ) : null}

    </div>
  );
}

function taskStatusLabel(task: { status: string; deadline: Date | null }, text: Record<UiTextKey, string>) {
  if (task.status !== "completed" && task.deadline && task.deadline < new Date()) return text.overdue;
  if (task.status === "completed") return text.done;
  if (task.status === "in_progress") return text.inProgress;
  return text.notStarted;
}

function taskStatusBadgeTone(task: { status: string; deadline: Date | null }) {
  if (task.status !== "completed" && task.deadline && task.deadline < new Date()) return "bg-red-100 text-red-700";
  if (task.status === "completed") return "bg-emerald-100 text-emerald-700";
  if (task.status === "in_progress") return "bg-amber-100 text-amber-700";
  return "bg-slate-100 text-slate-700";
}
