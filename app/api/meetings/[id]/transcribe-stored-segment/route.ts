import { after, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getOptionalUser } from "@/lib/session";
import { normalizeTranscriptionLanguageMode, transcribeStoredTrackRecording } from "@/lib/storage";
import { hasUsableTranscript } from "@/lib/transcript-quality";
import { rateLimitResponse } from "@/lib/rate-limit";
import { learnCallParticipantVoice } from "@/lib/voice/memory";
import { isRecentLiveMeeting } from "@/lib/meeting-duration";
import { verifyGuestTrackIdentity } from "@/lib/livekit-track-authorization";

export const dynamic = "force-dynamic";
// A participant's stored recording is one continuous file per connected
// stretch of the call (see register-track-recording).
// transcribeStoredTrackRecording splits anything over OpenRouter's ~24MB
// ceiling into a few pieces and transcribes them in parallel, so total
// time is close to one piece's time, not the sum - 240s leaves real
// headroom above that per-piece timeout.
export const maxDuration = 240;

// Second half of the deferred client-mesh recording flow (see
// register-track-recording, which only stores the raw audio). Once a
// participant's browser stops recording, it calls this once for the one
// continuous file it uploaded - triggered after the call ends instead of
// during it, so no AI activity happens while the call is still live. Same
// The owner may resume any track. An invited guest may transcribe only the
// track bound to their signed LiveKit participant identity.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;

    const body = await request.json().catch(() => ({}));
    const speakerIdentity = String(body.speakerIdentity ?? "").trim();
    const index = Number(body.index);
    if (!speakerIdentity || !Number.isFinite(index)) {
      return NextResponse.json({ error: "speakerIdentity and index are required." }, { status: 400 });
    }

    const meeting = await prisma.meeting.findUnique({
      where: { id },
      select: { createdById: true, status: true, createdAt: true, smartNote: true }
    });
    if (!meeting) return NextResponse.json({ error: "Meeting not found." }, { status: 404 });
    const user = await getOptionalUser();
    const isOwner = user?.id === meeting.createdById;
    if (!isOwner) {
      if (!isRecentLiveMeeting(meeting) ||
          !await verifyGuestTrackIdentity(meeting.smartNote, body.room, body.inviteToken, body.livekitToken, speakerIdentity)) {
        return NextResponse.json({ error: "This recording does not belong to this participant." }, { status: 403 });
      }
    }

    const segment = await prisma.meetingTranscriptSegment.findFirst({
      where: { meetingId: id, speakerIdentity, segmentIndex: index }
    });
    if (!segment) {
      return NextResponse.json({ error: "Segment not found." }, { status: 404 });
    }
    if (segment.text.trim()) {
      // Already transcribed (retry after a flaky network response, etc.) -
      // idempotent, just return what's there.
      return NextResponse.json({ transcript: segment.text, index, alreadyDone: true });
    }
    if (!segment.audioUrl) {
      return NextResponse.json({ error: "No stored audio for this segment." }, { status: 404 });
    }

    // Guests share the meeting owner's budget; a guest cannot bypass the
    // provider call limit by minting fresh browser identities.
    const limited = await rateLimitResponse(meeting.createdById, "ai-transcribe");
    if (limited) return limited;

    // Stored as plain text, without a "Name:" prefix baked in - the final
    // assembly step (merge-transcript) applies the speaker label once, using
    // a placeholder-aware resolver. Labeling here too would double-stamp a
    // name once assembly re-labels it, and if this participant joined
    // without typing a name, the raw display name is just the anonymous-join
    // placeholder ("Local User"/"KhmerMeet User") - baking that in as if it
    // were their real name would be permanent and unfixable later.
    const languageMode = normalizeTranscriptionLanguageMode(segment.languageMode);
    let incomplete = false;
    const transcript = await transcribeStoredTrackRecording(segment.audioUrl, languageMode, 180000, {
      speakerNames: [segment.speakerName || segment.speakerIdentity],
      singleSpeaker: true,
      onIncomplete: () => { incomplete = true; }
    });

    if (!hasUsableTranscript(transcript)) {
      return NextResponse.json({ transcript: "", skipped: true, index });
    }
    if (incomplete) {
      return NextResponse.json({ transcript, partial: true, index });
    }

    await prisma.meetingTranscriptSegment.update({
      where: { id: segment.id },
      data: { text: transcript.trim() }
    });

    // This track is one known person talking - remember their voice so a
    // later meeting can name them without them saying who they are. After
    // the response, so it never delays the transcript.
    after(async () => {
      const learned = await learnCallParticipantVoice(segment.id).catch((error) => {
        console.warn("Voice memory: could not learn from segment", segment.id, error instanceof Error ? error.message : error);
        return null;
      });
      if (learned) console.log("Voice memory:", JSON.stringify(learned));
    });

    return NextResponse.json({ transcript, index });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not transcribe stored segment." },
      { status: 500 }
    );
  }
}
