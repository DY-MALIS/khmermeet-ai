import path from "path";
import { after, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ownerWhere, requireUser } from "@/lib/session";
import { getEgressSegmentDurationSeconds } from "@/lib/livekit-egress";
import { downloadStoredAudio, isPlaceholderParticipantName, normalizeTranscriptionLanguageMode, transcribeAudio } from "@/lib/storage";
import { hasUsableTranscript } from "@/lib/transcript-quality";
import { rateLimitResponse } from "@/lib/rate-limit";
import { learnVoiceFromBytes } from "@/lib/voice/memory";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const limited = await rateLimitResponse(user.id, "ai-transcribe");
    if (limited) return limited;
    const { id } = await params;
    const meeting = await prisma.meeting.findFirst({ where: { id, ...ownerWhere(user) } });

    if (!meeting) {
      return NextResponse.json({ error: "No meeting found." }, { status: 404 });
    }

    const body = await request.json().catch(() => ({}));
    const objectPath = typeof body.objectPath === "string" ? body.objectPath.trim() : "";
    if (!objectPath.startsWith("vault/livekit-egress/") || objectPath.includes("..")) {
      return NextResponse.json({ error: "Invalid segment path." }, { status: 400 });
    }
    const index = Number(body.index ?? 0);
    const languageMode = normalizeTranscriptionLanguageMode(body.languageMode);
    const speakerIdentity = typeof body.speakerIdentity === "string" ? body.speakerIdentity.trim() : "";
    const speakerName = typeof body.speakerName === "string" ? body.speakerName.trim() : "";
    const startOffsetMs = Number(body.startOffsetMs);
    if (!speakerIdentity || !Number.isFinite(startOffsetMs)) {
      return NextResponse.json({ error: "speakerIdentity and startOffsetMs are required." }, { status: 400 });
    }

    const { data, mimeType } = await downloadStoredAudio(objectPath);
    const file = new File([new Uint8Array(data)], path.basename(objectPath), { type: mimeType });

    // No speakerNames passed here: this track is already single-speaker audio,
    // so the speaker label is attached externally (below) instead of asking
    // the model to guess/label speakers within the transcribed text itself.
    const transcript = await transcribeAudio(file, [], languageMode, {
      mode: "live",
      timeoutMs: 45000,
      singleSpeaker: true
    });

    if (!hasUsableTranscript(transcript)) {
      return NextResponse.json({ transcript: "", skipped: true, index });
    }

    const segmentDurationMs = getEgressSegmentDurationSeconds() * 1000;
    const startMs = startOffsetMs + (index - 1) * segmentDurationMs;
    const endMs = startMs + segmentDurationMs;

    const resolvedSpeakerName = speakerName || speakerIdentity;
    const segment = await prisma.meetingTranscriptSegment.create({
      data: {
        meetingId: id,
        speakerIdentity,
        speakerName: resolvedSpeakerName,
        segmentIndex: index,
        startMs,
        endMs,
        text: transcript.trim()
      }
    });

    // This window is one known person talking alone - remember their voice
    // so a later meeting can name them without them saying who they are.
    // After the response, so it never delays the transcript; audio is
    // already in memory from downloadStoredAudio above, so this skips the
    // storage round-trip learnVoiceFromRecording would otherwise make.
    if (!isPlaceholderParticipantName(resolvedSpeakerName)) {
      after(async () => {
        const learned = await learnVoiceFromBytes({
          ownerId: user.id,
          name: resolvedSpeakerName,
          bytes: data,
          meetingId: id,
          source: "call",
          sourceKey: `segment:${segment.id}`
        }).catch((error) => {
          console.warn("Voice memory: could not learn from segment", segment.id, error instanceof Error ? error.message : error);
          return null;
        });
        if (learned) console.log("Voice memory:", JSON.stringify(learned));
      });
    }

    return NextResponse.json({ transcript, index });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? sanitizeError(error.message) : "Could not transcribe audio segment." },
      { status: 500 }
    );
  }
}

function sanitizeError(message: string) {
  return message
    .replace(/key=AIza[0-9A-Za-z_-]+/g, "key=[hidden]")
    .replace(/AIza[0-9A-Za-z_-]+/g, "[hidden-api-key]")
    .slice(0, 500);
}
