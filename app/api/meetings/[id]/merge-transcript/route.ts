import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { ownerWhere, requireUser } from "@/lib/session";
import {
  createSegmentSpeakerLabelResolver,
  forceSingleSpeakerLabel,
  isPlaceholderParticipantName,
  normalizeTranscriptionLanguageMode,
  refineSavedTranscript,
  transcribeStoredTrackRecording
} from "@/lib/storage";
import { hasUsableTranscript } from "@/lib/transcript-quality";
import { rateLimitResponse } from "@/lib/rate-limit";
import { clampMeetingDurationSeconds } from "@/lib/meeting-duration";
import { meetingChunkStore } from "@/lib/meeting-audio-chunk-store";
import { expectedSpeakerTrackCount } from "@/lib/transcription-source";
import { attributeMixedSpeakerTurns } from "@/lib/speaker-text-attribution";
import { mergeParticipantRoster } from "@/lib/participant-roster";

// Segments are normally transcribed by the client calling
// transcribe-stored-segment right after it stops recording (see
// stopLocalTrackRecording in livekit-call-room.tsx) - this only catches
// stragglers left behind if that didn't finish (a tab closed early, a
// flaky request). A rejoin can produce another timed recording for the same
// participant. This pass stays time-boxed so leftover recordings
// doesn't risk the same kind of timeout this route was fixed for earlier.
async function catchUpPendingSegments(
  segments: Array<{ id: string; text: string; audioUrl: string | null; languageMode: string | null; speakerName: string | null; speakerIdentity: string }>,
  deadline: number
) {
  const pending = segments.filter((segment) => !segment.text.trim() && segment.audioUrl);
  if (!pending.length) return;

  const queue = [...pending];
  async function worker() {
    while (queue.length && Date.now() < deadline) {
      const segment = queue.shift();
      if (!segment || !segment.audioUrl) continue;
      try {
        const languageMode = normalizeTranscriptionLanguageMode(segment.languageMode);
        const speakerName = segment.speakerName || segment.speakerIdentity;
        // Stored as plain text, without a "Name:" prefix baked in - the final
        // assembly below applies the speaker label once, using a
        // placeholder-aware resolver (a participant who joined without
        // typing a name has only the anonymous-join placeholder here, which
        // must not be stamped in as if it were their real name).
        let incomplete = false;
        const transcript = await transcribeStoredTrackRecording(
          segment.audioUrl,
          languageMode,
          Math.max(15000, Math.min(150000, deadline - Date.now())),
          { speakerNames: [speakerName], singleSpeaker: true, onIncomplete: () => { incomplete = true; } }
        );
        if (!incomplete && hasUsableTranscript(transcript)) {
          const trimmed = transcript.trim();
          await prisma.meetingTranscriptSegment.update({ where: { id: segment.id }, data: { text: trimmed } });
          segment.text = trimmed;
        }
      } catch {
        // Best-effort - this segment just stays out of the final transcript.
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, pending.length) }, worker));
}

export const dynamic = "force-dynamic";
// Catch-up transcription of a full-length recording (see above) can itself
// take a couple minutes for a long call, on top of the refine pass's own
// ~55s internal ceiling - 280s (near Vercel's practical function limit)
// gives real headroom for both instead of the tight margin that caused a
// real production timeout earlier.
export const maxDuration = 280;

// Keep a safety margin for the final database write and HTTP response. Vercel
// terminates the invocation at maxDuration, so every expensive stage below
// must share this deadline instead of each consuming its own full timeout.
const WORK_DEADLINE_MS = 260000;
const FINALIZE_RESERVE_MS = 10000;
const REFINE_RESERVE_MS = 60000;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const workDeadline = Date.now() + WORK_DEADLINE_MS;
  try {
    const user = await requireUser();
    const limited = await rateLimitResponse(user.id, "ai-generate");
    if (limited) return limited;
    const { id } = await params;
    const meeting = await prisma.meeting.findFirst({ where: { id, ...ownerWhere(user) } });
    if (!meeting) {
      return NextResponse.json({ error: "No meeting found." }, { status: 404 });
    }

    const body = await request.json().catch(() => ({}));
    const duration = "duration" in body ? clampMeetingDurationSeconds(body.duration) : undefined;
    const segments = await prisma.meetingTranscriptSegment.findMany({
      where: { meetingId: id },
      orderBy: [{ startMs: "asc" }, { segmentIndex: "asc" }, { id: "asc" }]
    });
    if (!segments.length && !meeting.audioUrl) {
      // Closes out the transient "recording" status (set by
      // /api/meetings/start-live for the client-mesh per-speaker recording
      // path) when neither a participant track nor the mixed backup exists.
      // When mixed audio was saved, continue below and transcribe it even if
      // every individual microphone upload failed.
      if (meeting.status === "recording") {
        await prisma.meeting.update({ where: { id }, data: { status: "recorded", duration: duration ?? meeting.duration } });
      }
      return NextResponse.json({ transcript: "", merged: false });
    }

    // Reserve most of the 280s budget for this catch-up pass, leaving the
    // refine call below (its own 55s internal ceiling) real room to run.
    await catchUpPendingSegments(
      segments,
      Math.min(Date.now() + 200000, workDeadline - REFINE_RESERVE_MS)
    );
    const pendingAudioSegments = segments.some((segment) => segment.audioUrl && !segment.text.trim());

    const speakerNames = [
      ...new Set(
        [
          ...(meeting.speakerNames ?? []),
          ...segments.map((segment) => segment.speakerName ?? "")
        ]
          .map((name) => name.trim())
          .filter((name) => name && !isPlaceholderParticipantName(name))
      )
    ];
    const usableSegmentCount = segments.filter((segment) => segment.text.trim()).length;
    const recordedSpeakerCount = new Set(segments.filter((segment) => segment.audioUrl).map((segment) => segment.speakerIdentity)).size;
    const expectedSpeakerCount = expectedSpeakerTrackCount(meeting.smartNote, speakerNames.length, recordedSpeakerCount);
    const hasChronologicalSpeakerSegments = new Set(segments
      .filter((segment) => segment.text.trim() && !segment.audioUrl && segment.endMs > segment.startMs)
      .map((segment) => segment.speakerIdentity)
    ).size >= expectedSpeakerCount;
    if (!meeting.audioUrl && !hasChronologicalSpeakerSegments &&
      (recordedSpeakerCount > 1 || expectedSpeakerCount > recordedSpeakerCount ||
        segments.some((segment) => segment.text.trim() && !segment.audioUrl))) {
      return NextResponse.json({
        transcript: meeting.transcript ?? "",
        merged: false,
        partial: true,
        message: "Speaker recordings overlap, and the mixed recording is missing. Their words cannot be placed in conversation order."
      });
    }
    // Per-speaker stored recordings can overlap in time; appending them would
    // group one speaker's whole connected stretch before the
    // next. LiveKit server track segments are already sliced by time and
    // carry the registered participant name, so they are the preferred
    // source. The mixed backup is only the fallback when those timed
    // per-speaker segments are not available.
    const shouldUseMixedAudio =
      Boolean(meeting.audioUrl) &&
      !hasChronologicalSpeakerSegments &&
      (expectedSpeakerCount > 1 || usableSegmentCount < 2 || usableSegmentCount < expectedSpeakerCount);

    const mixedAudioBudget = workDeadline - Date.now() - REFINE_RESERVE_MS;
    const canTranscribeMixedAudio = shouldUseMixedAudio && meeting.audioUrl && mixedAudioBudget >= 15000;
    // Resolves each segment's label once, here at final assembly: the real
    // registered name, or - for a participant who joined without typing one
    // - a generic "Speaker N" stable for that identity.
    const resolveSegmentLabel = createSegmentSpeakerLabelResolver();
    // Set when a long call's mixed recording ran out of budget partway
    // through its chunks - the transcript is real but missing the tail, so
    // the response says so rather than presenting it as the whole call.
    let incompleteLongRecording = false;
    let completeMixedAudio = false;
    const segmentTranscript = segments
      .filter((segment) => segment.text.trim())
      .map((segment) => forceSingleSpeakerLabel(segment.text, resolveSegmentLabel(segment.speakerName, segment.speakerIdentity)))
      .join("\n");
    const rawTranscript =
      canTranscribeMixedAudio && meeting.audioUrl
        ? await transcribeStoredTrackRecording(
            meeting.audioUrl,
            normalizeTranscriptionLanguageMode(meeting.language),
            Math.min(180000, mixedAudioBudget),
            {
              // Mixed audio cannot prove which registered person spoke each
              // turn. Keep its labels generic instead of guessing from the
              // meeting roster.
              speakerNames: [],
              singleSpeaker: false,
              durationSeconds: duration ?? meeting.duration,
              chunkStore: meetingChunkStore(id),
              onIncomplete: () => {
                incompleteLongRecording = true;
              }
            }
          ).then((text) => {
            completeMixedAudio = !incompleteLongRecording && hasUsableTranscript(text);
            return text;
          }).catch(() => meeting.transcript ?? "")
        : shouldUseMixedAudio ? meeting.transcript ?? "" : segmentTranscript;
    // The mixed backup retains conversation order. A participant's own mic
    // transcript can identify distinctive turns without guessing from the
    // roster or assuming Speaker 1 means the first person who joined.
    const namedMixedTranscript = shouldUseMixedAudio
      ? attributeMixedSpeakerTurns(rawTranscript, segments
          .filter((segment) => segment.audioUrl && segment.text.trim() && segment.speakerName && !isPlaceholderParticipantName(segment.speakerName))
          .map((segment) => ({ name: segment.speakerName as string, text: segment.text })))
      : rawTranscript;
    let transcript = namedMixedTranscript;
    // A complete mixed recording covers speech even when a guest microphone
    // upload is absent. Missing per-person tracks must not keep that result
    // permanently marked partial or prevent its final cleanup pass.
    const partial = incompleteLongRecording || (shouldUseMixedAudio && !completeMixedAudio) ||
      (!shouldUseMixedAudio && !hasChronologicalSpeakerSegments && pendingAudioSegments);
    if (shouldUseMixedAudio && !hasUsableTranscript(rawTranscript)) {
      return NextResponse.json({ transcript: "", merged: false, partial: true,
        message: "The mixed recording is saved, but transcription needs another pass. Open the meeting to continue from saved audio progress." });
    }
    if (hasUsableTranscript(rawTranscript)) {
      // Each segment was transcribed live (mode:"live"), which skips the
      // refine/cleanup pass for latency - raw Khmer STT output comes back
      // with every syllable space-separated instead of properly joined
      // words. One refine pass now that all segments are merged, same as
      // recording-panel.tsx's finalize-transcript step.
      const languageMode = normalizeTranscriptionLanguageMode(meeting.language);
      const refineBudget = workDeadline - Date.now() - FINALIZE_RESERVE_MS;
      if (!partial && languageMode !== "km-en" && refineBudget < 5000) {
        throw new Error("Translation needs more time. The recording is saved; please try again.");
      }
      transcript = !partial && refineBudget >= 5000
        ? await refineSavedTranscript(namedMixedTranscript, languageMode, speakerNames, refineBudget)
        : namedMixedTranscript;
      // Don't overwrite `language` here: segments were already transcribed
      // using the language mode the user picked when recording, set on the
      // meeting when it was created. Forcing "km-en" here discarded that
      // choice and made summary/task generation ignore it downstream.
      const recordedParticipants = [...new Map(segments
        .filter((segment) => segment.speakerName && !isPlaceholderParticipantName(segment.speakerName))
        .map((segment) => [segment.speakerIdentity, segment.speakerName as string])).values()];
      await prisma.meeting.update({
        where: { id },
        data: { transcript, summary: null, status: "transcribed", duration: duration ?? meeting.duration,
          speakerNames: mergeParticipantRoster(meeting.speakerNames, recordedParticipants) }
      });
      if (completeMixedAudio) {
        await prisma.meetingAudioChunk.deleteMany({ where: { meetingId: id } }).catch(() => undefined);
      }
    }

    revalidatePath("/transcripts");
    revalidatePath("/summaries");
    revalidatePath("/dashboard");
    revalidatePath(`/transcripts/${id}`);

    return NextResponse.json({
      transcript,
      merged: true,
      ...(partial
        ? {
            partial: true,
            message:
              "Some saved audio still has no complete transcript. The text shown so far is partial; run transcription again to continue from the saved recording."
          }
        : {})
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not merge transcript segments." },
      { status: 500 }
    );
  }
}

