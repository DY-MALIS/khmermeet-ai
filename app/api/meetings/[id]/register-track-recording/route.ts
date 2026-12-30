import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isPlaceholderParticipantName, normalizeTranscriptionLanguageMode } from "@/lib/storage";
import { clampMeetingDurationMs, isRecentLiveMeeting, MAX_MEETING_DURATION_MS } from "@/lib/meeting-duration";
import { getOptionalUser } from "@/lib/session";
import { verifyMeetingInviteToken } from "@/lib/livekit-invite";
import { verifyGuestTrackIdentity } from "@/lib/livekit-track-authorization";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

// Client-mesh per-speaker recording: each participant's own browser
// records only its own microphone as one continuous file per connection.
// Rejoining during a recording produces another timed segment,
// then uploads it directly to object storage (bypassing this server
// entirely for the actual bytes - see lib/client/direct-upload.ts) and
// calls this route just to register that upload against the meeting. No
// AI call happens here; transcription is a separate, later step
// (transcribe-stored-segment). No-account guests can register their own
// recording only with a valid invite and signed participant token.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const user = await getOptionalUser();

    const meeting = await prisma.meeting.findUnique({ where: { id } });
    if (!meeting || !isRecentLiveMeeting(meeting)) {
      return NextResponse.json({ error: "No live recording found for this meeting." }, { status: 404 });
    }
    const speakerIdentity = String(body.speakerIdentity ?? "").trim();
    const hasOwnerAccess = user?.id === meeting.createdById;
    if (!hasOwnerAccess && !verifyMeetingInviteToken(meeting.smartNote, body.room, body.inviteToken)) {
      return NextResponse.json({ error: "Invite link is required to register this recording." }, { status: 401 });
    }
    const guestIdentity = hasOwnerAccess ? null : await verifyGuestTrackIdentity(
      meeting.smartNote, body.room, body.inviteToken, body.livekitToken, speakerIdentity
    );
    if (!hasOwnerAccess && !guestIdentity) {
      return NextResponse.json({ error: "The participant token does not match this recording." }, { status: 403 });
    }

    const speakerName = hasOwnerAccess ? String(body.speakerName ?? "").trim() : guestIdentity?.name ?? "";
    const audioUrl = String(body.audioUrl ?? "").trim();
    const durationMs = clampMeetingDurationMs(body.durationMs);
    const index = body.index === undefined ? 1 : Number(body.index);
    const startMs = clampMeetingDurationMs(body.startMs ?? 0);
    if (!speakerIdentity || !audioUrl) {
      return NextResponse.json({ error: "speakerIdentity, audioUrl, and durationMs are required." }, { status: 400 });
    }
    const vaultPrefix = "/api/storage/vault/audio/";
    const encodedPath = audioUrl.startsWith(vaultPrefix) ? audioUrl.slice(vaultPrefix.length) : "";
    let audioPath = "";
    try { audioPath = decodeURIComponent(encodedPath); } catch { /* invalid URL encoding */ }
    if (!audioPath || /[?#\\]/.test(audioPath) || audioPath.split("/").some((part) => !part || part === "." || part === "..")) {
      return NextResponse.json({ error: "Recording must be stored in the meeting audio vault." }, { status: 400 });
    }
    if (!Number.isSafeInteger(index) || index < 1 || index > 2_000_000_000) {
      return NextResponse.json({ error: "Invalid recording segment index." }, { status: 400 });
    }
    const languageMode = normalizeTranscriptionLanguageMode(body.languageMode);
    const displayName = speakerName || speakerIdentity;
    // meeting.speakerNames is the "known real names" roster (used as a
    // transcription hint and to gate the self-introduction fallback) - a
    // participant who joined without typing their own name has only the
    // anonymous-join placeholder here ("Local User"/"KhmerMeet User"), which
    // must not be recorded as if it were their real name. The segment's own
    // speakerName column below still keeps the raw value; final transcript
    // assembly resolves it to a generic label instead (see
    // createSegmentSpeakerLabelResolver).

    // A network retry with the same uploaded file must keep any transcription
    // already saved for it. A different upload replaces the prior recording.
    const previous = await prisma.meetingTranscriptSegment.findFirst({
      where: { meetingId: id, speakerIdentity, segmentIndex: index },
      select: { audioUrl: true }
    });
    if (previous?.audioUrl === audioUrl) return NextResponse.json({ registered: true, alreadyDone: true });
    await prisma.meetingTranscriptSegment.deleteMany({
      where: { meetingId: id, speakerIdentity, segmentIndex: index }
    });
    await prisma.meetingTranscriptSegment.create({
      data: {
        meetingId: id,
        speakerIdentity,
        speakerName: displayName,
        segmentIndex: index,
        startMs: Math.round(startMs),
        endMs: Math.round(Math.min(MAX_MEETING_DURATION_MS, startMs + durationMs)),
        text: "",
        audioUrl,
        languageMode
      }
    });
    if (displayName && !isPlaceholderParticipantName(displayName)) {
      // Each browser registers its own recording at roughly the same time.
      // An atomic array append keeps another participant's name from being
      // overwritten by a stale read of the meeting row.
      await prisma.meeting.updateMany({
        where: { id, NOT: { speakerNames: { has: displayName } } },
        data: { speakerNames: { push: displayName } }
      });
    }

    return NextResponse.json({ registered: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not register the recording." },
      { status: 500 }
    );
  }
}
