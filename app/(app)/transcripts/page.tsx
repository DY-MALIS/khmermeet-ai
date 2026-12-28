import { FileText, Volume2 } from "lucide-react";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { ownerWhere, requireUser } from "@/lib/session";
import { TranscriptCardBody } from "@/components/transcript-card-body";
import { EmptyState } from "@/components/ui";
import { formatMeetingDuration } from "@/lib/time-format";
import { hasUsableTranscript } from "@/lib/transcript-quality";
import { keepTrustedSpeakerLabels } from "@/lib/speaker-labels";
import { TranscribeAudioButton } from "@/components/transcribe-audio-button";
import { RecordedAudioPlayer } from "@/components/recorded-audio-player";
import { applyKnownSpeakerLabels, isPlaceholderParticipantName } from "@/lib/storage";
import { getServerUiText } from "@/lib/server-ui-text";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function TranscriptsPage({
  searchParams
}: {
  searchParams?: Promise<{ focus?: string; autoTranscribe?: string }>;
}) {
  const user = await requireUser();
  const query = searchParams ? await searchParams : {};
  const focusMeetingId = query.focus ?? "";
  const autoTranscribeFocused = query.autoTranscribe === "1" || query.autoTranscribe === "true";
  const { language, text } = await getServerUiText();
  const data = await prisma.meeting
    .findMany({
      where: { ...ownerWhere(user), ...(focusMeetingId ? { id: focusMeetingId } : {}) },
      select: {
        id: true,
        title: true,
        updatedAt: true,
        duration: true,
        audioUrl: true,
        transcript: true,
        speakerNames: true,
        transcriptSegments: {
          where: { audioUrl: { not: null } },
          orderBy: [{ startMs: "asc" }, { segmentIndex: "asc" }, { id: "asc" }],
          select: { id: true, speakerName: true, speakerIdentity: true, audioUrl: true }
        }
      },
      orderBy: { updatedAt: "desc" },
      take: 20
    })
    .then((meetings) => ({ meetings, dbUnavailable: false }))
    .catch(() => ({ meetings: [], dbUnavailable: true }));
  const { meetings, dbUnavailable } = data;

  return (
    <div className="space-y-6">
      <div className="kh-page-hero">
        <p className="text-sm font-semibold text-leaf">{language === "km" ? "អត្ថបទប្រជុំ" : "Transcript"}</p>
        <h1 className="text-3xl font-bold text-ink">{text.transcriptTitle}</h1>
        <p className="mt-2 text-sm text-slate-500">{text.transcriptDescription}</p>
        {focusMeetingId ? (
          <Link href="/transcripts" className="kh-button-secondary mt-4 inline-flex">
            {language === "km" ? "មើលអត្ថបទប្រជុំទាំងអស់" : "View all transcripts"}
          </Link>
        ) : null}
      </div>
      {dbUnavailable ? (
        <div className="rounded-lg border border-saffron/30 bg-saffron/10 p-4 text-sm text-ink">
          {text.transcriptDbUnavailable}
        </div>
      ) : null}
      {!dbUnavailable && meetings.length ? (
        <div className={`transcript-grid grid gap-4${focusMeetingId ? "" : " xl:grid-cols-2"}`}>
          {meetings.map((meeting) => {
            const speakerNames = Array.from(
              new Set(
                (meeting.transcriptSegments.length
                  ? meeting.transcriptSegments.map((segment) => segment.speakerName ?? "")
                  : meeting.speakerNames ?? [])
                  .map((name) => name.trim())
                  .filter((name) => !isPlaceholderParticipantName(name))
              )
            ).slice(0, 100);
            const transcript = keepTrustedSpeakerLabels(
              applyKnownSpeakerLabels(meeting.transcript ?? "", speakerNames), speakerNames
            );
            const usableTranscript = hasUsableTranscript(transcript);
            const audioItems = meeting.audioUrl
              ? [{ key: "meeting-audio", label: text.recordedAudio, audioUrl: meeting.audioUrl }]
              : meeting.transcriptSegments
                  .filter((segment) => segment.audioUrl)
                  .map((segment) => ({
                    key: segment.id,
                    label: segment.speakerName || segment.speakerIdentity || (language === "km" ? "សំឡេងអ្នកចូលរួម" : "Participant audio"),
                    audioUrl: segment.audioUrl as string
                  }));

            const isFocused = meeting.id === focusMeetingId;
            return (
              <article
                id={`transcript-${meeting.id}`}
                className={`transcript-card kh-card scroll-mt-4 p-5${isFocused ? " ring-2 ring-leaf/60" : ""}`}
                key={meeting.id}
              >
                <div className="mb-4 flex items-start gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-leaf/10 text-leaf">
                    {usableTranscript ? <FileText className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link href={`/transcripts/${meeting.id}`} className="text-lg font-bold text-ink hover:text-leaf">
                      {meeting.title}
                    </Link>
                    <p className="text-sm text-slate-500">
                      {meeting.updatedAt.toLocaleString()} · {formatMeetingDuration(meeting.duration)}
                    </p>
                  </div>
                </div>
                {audioItems.length ? (
                  <div className="mb-4 space-y-3 rounded-lg border border-slate-100 bg-slate-50 p-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      {text.recordedAudio}
                    </p>
                    {audioItems.map((item) => (
                      <RecordedAudioPlayer
                        key={item.key}
                        label={audioItems.length > 1 ? item.label : undefined}
                        src={item.audioUrl}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="mb-4 rounded-lg border border-saffron/30 bg-saffron/10 p-3 text-sm leading-6 text-ink">
                    <p className="font-semibold">{text.noRecordedAudioForRecord}</p>
                    <p className="mt-1 text-slate-600">
                      {text.noRecordedAudioForRecordDescription}
                    </p>
                  </div>
                )}
                {usableTranscript ? (
                  <TranscriptCardBody meetingId={meeting.id} initialTranscript={transcript} />
                ) : (
                  <div className="rounded-lg border border-dashed border-slate-200 p-4 text-sm leading-6 text-slate-600">
                    <p className="font-semibold text-ink">{text.noRealTranscript}</p>
                  <p className="mt-1">
                    {text.noRealTranscriptDescription}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {meeting.audioUrl || meeting.transcriptSegments.some((segment) => segment.audioUrl) ? (
                      <TranscribeAudioButton
                        meetingId={meeting.id}
                        autoStart={isFocused && autoTranscribeFocused}
                      />
                    ) : null}
                    <Link className="kh-button-secondary inline-flex" href={`/transcripts/${meeting.id}`}>
                      {language === "km" ? "បើកកិច្ចប្រជុំ" : "Open meeting"}
                    </Link>
                  </div>
                </div>
              )}
              </article>
            );
          })}
        </div>
      ) : !dbUnavailable ? (
        <EmptyState title={text.noTranscriptsYet} description={text.noTranscriptsYetDescription} />
      ) : null}
    </div>
  );
}
