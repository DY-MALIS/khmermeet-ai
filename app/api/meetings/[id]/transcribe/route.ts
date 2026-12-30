import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { ownerWhere, requireUser } from "@/lib/session";
import {
  createSegmentSpeakerLabelResolver,
  forceSingleSpeakerLabel,
  isPlaceholderParticipantName,
  getStoredAudioSize,
  normalizeTranscriptionLanguageMode,
  refineSavedTranscript,
  sanitizeKnownSpeakerNames,
  transcribeStoredTrackRecording
} from "@/lib/storage";
import { meetingChunkStore } from "@/lib/meeting-audio-chunk-store";
import { hasUsableTranscript } from "@/lib/transcript-quality";
import { spellTranscriptNumberWords } from "@/lib/transcript-number-words";
import { assembleSavedAudioChunks } from "@/lib/transcript-progress";
import { checkOpenRouterKeyStatus } from "@/lib/ai/openrouter";
import { publicAiTranscriptionError } from "@/lib/api-error-messages";
import { rateLimitResponse } from "@/lib/rate-limit";
import { recogniseVoiceFromRecording, rememberedVoices } from "@/lib/voice/memory";
import { chargeAudioUsage } from "@/lib/usage-quota";
import { expectedSpeakerTrackCount, shouldTranscribeMixedRecording } from "@/lib/transcription-source";
import { attributeMixedSpeakerTurns } from "@/lib/speaker-text-attribution";
import { mergeParticipantRoster } from "@/lib/participant-roster";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const WORK_DEADLINE_MS = 270000;
const FINALIZE_RESERVE_MS = 10000;
const REFINE_RESERVE_MS = 60000;
const MINIMUM_ATTEMPT_MS = 12000;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const workDeadline = Date.now() + WORK_DEADLINE_MS;
  let authorizedMeetingId = "";
  let translatingFinalTranscript = false;
  let requestedTranslationMode: "km" | "en" | null = null;
  try {
    const user = await requireUser();
    const limited = await rateLimitResponse(user.id, "ai-transcribe");
    if (limited) return limited;
    const { id } = await params;
    const meeting = await prisma.meeting.findFirst({
      where: { id, ...ownerWhere(user) },
      include: {
        transcriptSegments: {
          orderBy: [{ startMs: "asc" }, { segmentIndex: "asc" }, { id: "asc" }]
        }
      }
    });

    if (!meeting) {
      return NextResponse.json({ error: "No meeting found." }, { status: 404 });
    }
    authorizedMeetingId = id;

    const body = await readTranscriptionBody(request);
    const languageMode = normalizeTranscriptionLanguageMode(body.languageMode ?? meeting.language);
    requestedTranslationMode = languageMode === "km-en" ? null : languageMode;
    if (body.translateOnly) {
      if (languageMode === "km-en") {
        return NextResponse.json({ error: "Choose Khmer or English to translate the saved transcript." }, { status: 400 });
      }
      if (!hasUsableTranscript(meeting.transcript ?? "")) {
        return NextResponse.json({ error: "No saved transcript is available to translate." }, { status: 400 });
      }
      translatingFinalTranscript = true;
      const transcript = await refineSavedTranscript(meeting.transcript as string, languageMode, meeting.speakerNames, 55000);
      await prisma.meeting.update({ where: { id }, data: { transcript, language: languageMode, summary: null } });
      revalidatePath(`/transcripts/${id}`);
      revalidatePath("/transcripts");
      revalidatePath("/summaries");
      return NextResponse.json({ transcript });
    }

    if (!meeting.audioUrl && !meeting.transcriptSegments.length) {
      return NextResponse.json({ error: "No audio file found for this meeting." }, { status: 400 });
    }

    // The very first transcription of newly uploaded/recorded audio is
    // already paid for by the upload charge (sourceKey "audio:...") - only
    // a deliberate RE-transcribe of audio that already has a transcript
    // spends quota again. Keying on the meeting's own audioUrl (not a
    // per-click id) makes every retry of the same unchanged recording -
    // whether that's this click's internal retry loop or clicking
    // Re-transcribe again later on the same audio - an idempotent no-op
    // instead of a second charge; charging up front (before the actual AI
    // call) also means an account out of quota is blocked before spending
    // the OpenRouter request at all, not after.
    if (hasUsableTranscript(meeting.transcript ?? "") && meeting.audioUrl && meeting.duration > 0) {
      await chargeAudioUsage(user.id, `retranscribe:${id}:${meeting.audioUrl}`, meeting.duration);
    }
    const participantAudioSegments = meeting.transcriptSegments.filter((segment) => segment.audioUrl);
    // Segment names come from call participants. Uploaded recordings have no
    // segments, so their saved names are the user-supplied transcription hint.
    const speakerNames = [
      ...new Set([
        ...sanitizeKnownSpeakerNames(body.speakerNames),
        ...(meeting.speakerNames ?? []),
        ...meeting.transcriptSegments.map((segment) => segment.speakerName ?? "")
          .filter((name) => !isPlaceholderParticipantName(name))
      ])
    ].slice(0, 100);
    const recognisedTrackNames = new Map<string, string>();
    const unnamedTracks = participantAudioSegments.filter((segment) =>
      segment.speakerIdentity && isPlaceholderParticipantName(segment.speakerName || segment.speakerIdentity)
    );
    const knownVoices = unnamedTracks.length ? await rememberedVoices(user.id).catch(() => []) : [];
    const trackMatches: Array<{ identity: string; name: string } | null> = [];
    if (knownVoices.length) {
      // Each recognition decodes up to 15 minutes of audio. Bound concurrent
      // FFmpeg/ONNX work so a large call cannot start one job per participant.
      for (let offset = 0; offset < unnamedTracks.length; offset += 2) {
        if (Date.now() >= workDeadline - REFINE_RESERVE_MS) break;
        const batch = await Promise.all(unnamedTracks.slice(offset, offset + 2).map(async (segment) => {
          const match = await recogniseVoiceFromRecording(user.id, segment.audioUrl as string, knownVoices).catch(() => null);
          return match ? { identity: segment.speakerIdentity, name: match.name } : null;
        }));
        trackMatches.push(...batch);
      }
    }
    const conflictingTrackNames = new Set<string>();
    for (const match of trackMatches) {
      if (!match) continue;
      const earlier = recognisedTrackNames.get(match.identity);
      if (earlier && earlier !== match.name) conflictingTrackNames.add(match.identity);
      recognisedTrackNames.set(match.identity, match.name);
    }
    for (const identity of conflictingTrackNames) recognisedTrackNames.delete(identity);
    const segmentSpeakerName = (segment: { speakerName: string | null; speakerIdentity: string }) =>
      recognisedTrackNames.get(segment.speakerIdentity) || segment.speakerName || segment.speakerIdentity;
    const chronologicalSpeakerSegments = meeting.transcriptSegments.filter(
      (segment) => segment.text.trim() && !segment.audioUrl && segment.endMs > segment.startMs
    );
    // LiveKit server track segments are already sliced by time and carry the
    // registered participant name. Prefer those because they preserve both
    // the call roster and the spoken order. Per-participant full-call files
    // all start at 0ms, so concatenating those would group by person; mixed
    // audio stays as the fallback when timed track segments are unavailable.
    const hasSavedMixedProgress = Boolean(meeting.audioUrl) &&
      await prisma.meetingAudioChunk.count({ where: { meetingId: id } }).then((count) => count > 0).catch(() => false);
    const recordedSpeakerCount = new Set(participantAudioSegments.map((segment) => segment.speakerIdentity)).size;
    const expectedSpeakerCount = expectedSpeakerTrackCount(meeting.smartNote, speakerNames.length, recordedSpeakerCount);
    const hasChronologicalSpeakerSegments =
      new Set(chronologicalSpeakerSegments.map((segment) => segment.speakerIdentity)).size >= expectedSpeakerCount;
    const shouldUseMixedAudio = shouldTranscribeMixedRecording({
      hasMixedRecording: Boolean(meeting.audioUrl),
      fresh: body.fresh,
      hasSavedMixedProgress,
      hasChronologicalSpeakerSegments,
      participantTrackCount: recordedSpeakerCount,
      speakerCount: expectedSpeakerCount
    });
    if (!meeting.audioUrl && !hasChronologicalSpeakerSegments &&
      (recordedSpeakerCount > 1 || expectedSpeakerCount > recordedSpeakerCount || chronologicalSpeakerSegments.length > 0)) {
      return NextResponse.json({
        error: "The mixed recording is missing and speaker tracks do not cover every participant. The saved words cannot be placed in reliable conversation order; the previous transcript was not changed."
      }, { status: 422 });
    }
    if (body.fresh && !meeting.audioUrl && !participantAudioSegments.length) {
      return NextResponse.json({ error: "The original audio is unavailable for a full recheck. The saved transcript was not changed." }, { status: 422 });
    }
    const freshTrackUpdates: Array<{ id: string; text: string }> = [];
    let freshTrackIncomplete = false;
    let rawTranscript = "";
    // Set when part of a long recording did not transcribe completely -
    // either the budget ran out before every chunk was reached (the tail is
    // missing), or a chunk came back far too short for how long it runs even
    // after its retries (speech missing from the middle). Either way the
    // transcript below is real but incomplete, so the response has to say so
    // instead of presenting it as the whole meeting.
    let incompleteLongRecording = false;
    let silentAudioSeconds = 0;
    let transcriptSpeakerNames = speakerNames;
    // Resolves each segment's label once here at assembly time: the real
    // registered name, or - for a participant who joined without typing one
    // - a generic "Speaker N" stable for that identity. Unknown speakers
    // keep generic labels; AI does not infer an identity from speech.
    const resolveSegmentLabel = createSegmentSpeakerLabelResolver();

    if (chronologicalSpeakerSegments.length && !shouldUseMixedAudio && !body.fresh) {
      rawTranscript = chronologicalSpeakerSegments
        .sort((a, b) => a.startMs - b.startMs || a.segmentIndex - b.segmentIndex)
        .map((segment) => forceSingleSpeakerLabel(segment.text, resolveSegmentLabel(segmentSpeakerName(segment), segment.speakerIdentity)))
        .join("\n");
      transcriptSpeakerNames = [
        ...new Set([
          ...speakerNames,
          ...chronologicalSpeakerSegments
            .map(segmentSpeakerName)
            .filter((name) => !isPlaceholderParticipantName(name))
        ])
      ];
    } else if (shouldUseMixedAudio && meeting.audioUrl) {
      // A mixed track contains several voices with no identity-to-microphone
      // mapping. Supplying the roster as a prompt hint can make the model
      // assign a real name by guess. Keep its turns generic; the saved roster
      // remains available separately, and per-person tracks can use names.
      transcriptSpeakerNames = [];
      if (await getStoredAudioSize(meeting.audioUrl) < 1500) {
        return NextResponse.json(
          {
            error:
              "The saved audio file is too small or empty. Please record again and speak clearly near the microphone."
          },
          { status: 422 }
        );
      }
      if (body.fresh) {
        // A user-requested full recheck must not reuse windows produced by
        // an older model. Keep the existing meeting transcript until the
        // new attempt has returned text.
        await prisma.meetingAudioChunk.deleteMany({ where: { meetingId: id } });
      }
      rawTranscript = await withinDeadline(
        transcribeStoredTrackRecording(meeting.audioUrl, languageMode, transcriptionBudget(workDeadline), {
          speakerNames: [],
          singleSpeaker: false,
          durationSeconds: meeting.duration || undefined,
          chunkStore: meetingChunkStore(id),
          onIncomplete: () => {
            incompleteLongRecording = true;
          },
          onSilentWindow: (seconds) => { silentAudioSeconds += seconds; }
        }),
        workDeadline - REFINE_RESERVE_MS
      );
    } else if (participantAudioSegments.length) {
      const parts = [];
      for (const segment of participantAudioSegments) {
        const speakerHint = segmentSpeakerName(segment);
        // A full recheck must actually listen to every saved track. Resume
        // mode alone may reuse completed text to save time and API credits.
        let text = body.fresh ? "" : segment.text.trim();
        const attemptTimeoutMs = transcriptionBudget(workDeadline);
        if (!text && attemptTimeoutMs >= MINIMUM_ATTEMPT_MS) {
          let incompleteSegment = false;
          text = await withinDeadline(
            transcribeStoredTrackRecording(
              segment.audioUrl as string,
              languageMode,
              attemptTimeoutMs,
              {
                speakerNames: [speakerHint],
                singleSpeaker: true,
                onIncomplete: () => { incompleteSegment = true; }
              }
            ),
            workDeadline - REFINE_RESERVE_MS
          ).catch(() => "");
          // Stored as plain text, without a "Name:" prefix baked in - it is
          // applied once below via resolveSegmentLabel, which falls back to
          // a generic label instead of a placeholder display name.
          if (!incompleteSegment && hasUsableTranscript(text)) {
            text = text.trim();
            if (body.fresh) {
              freshTrackUpdates.push({ id: segment.id, text });
            } else {
              const saved = await prisma.meetingTranscriptSegment.update({ where: { id: segment.id }, data: { text } })
                .then(() => true).catch(() => false);
              if (saved) segment.text = text;
            }
          }
          if (body.fresh && (incompleteSegment || !hasUsableTranscript(text))) freshTrackIncomplete = true;
        } else if (body.fresh) {
          freshTrackIncomplete = true;
        }
        const speakerName = resolveSegmentLabel(speakerHint, segment.speakerIdentity);
        parts.push({
          startMs: segment.startMs,
          text: text.trim() ? forceSingleSpeakerLabel(text, speakerName) : ""
        });
      }
      rawTranscript = parts
        .filter((part) => part.text)
        .sort((a, b) => a.startMs - b.startMs)
        .map((part) => part.text)
        .join("\n");
      transcriptSpeakerNames = [
        ...new Set([
          ...speakerNames,
          ...participantAudioSegments
            .map(segmentSpeakerName)
            .filter((name) => !isPlaceholderParticipantName(name))
        ])
      ];
      if (freshTrackIncomplete) {
        return NextResponse.json({ error: "A saved speaker track could not be fully re-transcribed. The previous transcript is still saved; please try again." }, { status: 422 });
      }
    } else if (meeting.audioUrl) {
      transcriptSpeakerNames = [];
      if (await getStoredAudioSize(meeting.audioUrl) < 1500) {
        return NextResponse.json(
          {
            error:
              "The saved audio file is too small or empty. Please record again and speak clearly near the microphone."
          },
          { status: 422 }
        );
      }
      rawTranscript = await withinDeadline(
        transcribeStoredTrackRecording(meeting.audioUrl, languageMode, transcriptionBudget(workDeadline), {
          speakerNames: [],
          singleSpeaker: false,
          durationSeconds: meeting.duration || undefined,
          chunkStore: meetingChunkStore(id),
          onIncomplete: () => {
            incompleteLongRecording = true;
          },
          onSilentWindow: (seconds) => { silentAudioSeconds += seconds; }
        }),
        workDeadline - REFINE_RESERVE_MS
      );
    }

    const completeMixedAudio = shouldUseMixedAudio && hasUsableTranscript(rawTranscript) && !incompleteLongRecording;
    const skippedPendingSegments = !completeMixedAudio && !body.fresh && participantAudioSegments.some((segment) => !segment.text.trim());
    const refineBudget = workDeadline - Date.now() - FINALIZE_RESERVE_MS;
    if (languageMode !== "km-en" && hasUsableTranscript(rawTranscript) && refineBudget < 5000) {
      throw new Error("Translation needs more time. The recording is saved; please try again.");
    }
    // Save translated text even while some audio windows remain unfinished.
    // The per-window cache retains the original words for the next pass.
    translatingFinalTranscript = languageMode !== "km-en";
    const namedRawTranscript = shouldUseMixedAudio
      ? attributeMixedSpeakerTurns(rawTranscript, participantAudioSegments
          .filter((segment) => segment.text.trim() && segment.speakerName && !isPlaceholderParticipantName(segment.speakerName))
          .map((segment) => ({ name: segment.speakerName as string, text: segment.text })))
      : rawTranscript;
    const transcript = spellTranscriptNumberWords((languageMode !== "km-en" || (!incompleteLongRecording && !skippedPendingSegments)) && refineBudget >= 5000
      ? await refineSavedTranscript(namedRawTranscript, languageMode, speakerNames, refineBudget)
      : namedRawTranscript);
    const silenceNotice = silentAudioSeconds >= 30
      ? ` The saved recording contains about ${Math.round(Math.min(silentAudioSeconds, meeting.duration || silentAudioSeconds) / 60)} minutes of silence; there are no spoken words to recover from those parts.`
      : "";

    if (!hasUsableTranscript(transcript)) {
      if (meeting.duration > 0 && silentAudioSeconds >= meeting.duration * 0.95) {
        return NextResponse.json({
          code: "NO_AUDIBLE_SPEECH",
          error: "The saved recording is nearly silent. There are no spoken words to transcribe. Check the original recording or microphone source."
        }, { status: 422 });
      }
      // Ask OpenRouter about the key before blaming the audio. A key that has
      // spent its limit fails every call with a 403, and every one of those
      // failures is swallowed on the way back up here (each attempt falls
      // back to "no text" so that one bad window cannot lose a whole
      // meeting), so an exhausted account and a model that heard nothing
      // arrive looking exactly alike. Confirmed live: this account's key hit
      // its limit and every recording came back with this message telling
      // the owner to press the button again, which could never have worked.
      const keyStatus = await checkOpenRouterKeyStatus();
      if (keyStatus?.exhausted) {
        const spent =
          keyStatus.limit !== null && keyStatus.usage !== null
            ? ` (បានប្រើ $${keyStatus.usage.toFixed(2)} ពីកម្រិតកំណត់ $${keyStatus.limit.toFixed(2)})`
            : "";
        return NextResponse.json(
          {
            error:
              `គណនី OpenRouter អស់កម្រិតកំណត់ហើយ${spent} ដូច្នេះ AI មិនអាចដំណើរការបានទេ។ សំឡេងរបស់អ្នកត្រូវបានរក្សាទុកពេញលេញ។ សូមបញ្ចូលទឹកប្រាក់ ឬដំឡើងកម្រិតកំណត់របស់ key នៅ openrouter.ai រួចចុច «បំលែងសំឡេងជាអក្សរឡើងវិញ»។ ការចុចឡើងវិញមុនពេលនោះ នឹងមិនអាចជោគជ័យឡើយ។`
          },
          { status: 402 }
        );
      }

      const durationHint = meeting.duration && meeting.duration < 10
        ? " This recording is only a few seconds long."
        : "";
      return NextResponse.json(
        {
          code: "EMPTY_TRANSCRIPT",
          error:
            `No words were returned from the saved recording after checking shorter audio parts.${durationHint} Your audio is saved. Play it to confirm the voice is audible; then try again if needed.`
        },
        { status: 422 }
      );
    }

    const speakerNamesToSave = [...new Set(sanitizeKnownSpeakerNames([...speakerNames, ...transcriptSpeakerNames]))].slice(0, 100);

    const meetingUpdate = prisma.meeting.update({
      where: { id },
      data: {
        transcript,
        summary: null,
        language: languageMode,
        status: "transcribed",
        speakerNames: mergeParticipantRoster(meeting.speakerNames, speakerNamesToSave)
      }
    });
    if (freshTrackUpdates.length) {
      await prisma.$transaction([
        ...freshTrackUpdates.map(({ id: segmentId, text }) =>
          prisma.meetingTranscriptSegment.update({ where: { id: segmentId }, data: { text } })
        ),
        meetingUpdate
      ]);
    } else {
      await meetingUpdate;
    }

    // The per-window rows only exist to carry a long recording across
    // requests. Once the whole meeting is assembled they are dead weight, and
    // leaving them behind would also make a later re-transcription reuse text
    // from a recording the user may have replaced.
    if (!incompleteLongRecording && !skippedPendingSegments) {
      await prisma.meetingAudioChunk.deleteMany({ where: { meetingId: id } }).catch(() => undefined);
    }

    revalidatePath("/transcripts");
    revalidatePath("/summaries");
    revalidatePath("/dashboard");
    revalidatePath(`/transcripts/${id}`);

    if (skippedPendingSegments) {
      return NextResponse.json({
        transcript,
        partial: true,
        code: "SPEAKER_LABELS_MISSING",
        message:
          "Saved every transcript segment captured so far. Some speaker audio may still need another pass; click Re-transcribe audio again to continue from the saved recording."
      });
    }

    if (
      transcript.length >= 400 &&
      !chronologicalSpeakerSegments.length &&
      !participantAudioSegments.length &&
      !/^\s*[^:\n]{1,60}:\s+\S/m.test(transcript)
    ) {
      return NextResponse.json({
        transcript,
        partial: true,
        message:
          "The speech was saved, but the AI did not separate speaker turns. Re-transcribe the saved audio to try separating voices again. Real names require registered participant names."
      });
    }

    if (incompleteLongRecording) {
      const progress = await savedChunkProgress(id);
      return NextResponse.json({
        ...progress,
        transcript,
        partial: true,
        message:
          (languageMode === "km-en"
            ? "Part of this recording did not transcribe completely. The audio is saved in full. Press Re-transcribe audio again to retry only the unfinished parts. The text shown so far may still be incomplete."
            : "Part of this recording did not transcribe completely. The words captured so far have been translated. Press Re-transcribe audio again to continue the unfinished parts.")
          + silenceNotice
      });
    }

    return NextResponse.json({
      transcript,
      ...(silentAudioSeconds >= 30 ? {
        message: `${silenceNotice.trim()} The transcript covers audible speech only; check the recording if you expected speech during that time.`
      } : {})
    });
  } catch (error) {
    if (authorizedMeetingId && !translatingFinalTranscript && error instanceof Error && error.message.toLowerCase().includes("timed out")) {
      const progress = await savedChunkProgress(authorizedMeetingId).catch(() => null);
      if (progress && hasUsableTranscript(progress.transcript)) {
        const transcript = requestedTranslationMode
          ? await refineSavedTranscript(progress.transcript, requestedTranslationMode, [], 50000).catch(() => "")
          : progress.transcript;
        if (!hasUsableTranscript(transcript)) {
          return NextResponse.json({ error: "The audio progress was saved, but translation needs another attempt. Please continue transcription." }, { status: 504 });
        }
        await prisma.meeting.update({
          where: { id: authorizedMeetingId },
          data: { transcript, language: requestedTranslationMode ?? undefined, summary: null, status: "transcribed" }
        }).catch(() => undefined);
        revalidatePath(`/transcripts/${authorizedMeetingId}`);
        revalidatePath("/transcripts");
        return NextResponse.json({
          ...progress,
          transcript,
          partial: true,
          message: `Processed ${progress.savedChunks} of ${progress.totalChunks} audio parts. Some parts may still be incomplete; continue transcription to retry them.`
        });
      }
    }
    const publicError = publicAiTranscriptionError(error);
    return NextResponse.json(
      { error: publicError.message },
      { status: publicError.status }
    );
  }
}

async function savedChunkProgress(meetingId: string) {
  const rows = await prisma.meetingAudioChunk.findMany({
    where: { meetingId },
    select: { chunkIndex: true, totalChunks: true, text: true }
  });
  return assembleSavedAudioChunks(rows);
}

function transcriptionBudget(workDeadline: number) {
  // 200s, not the old 180s: the outer withinDeadline() race already caps this
  // work at workDeadline - REFINE_RESERVE_MS (210s), and refineSavedTranscript
  // only needs the 60s reserve after it, so 30 of the 300s the platform allows
  // were simply going unused. Those seconds go to the chunked path, which is
  // where a long recording runs out of time and loses its tail - and they are
  // what makes room for a chunk that came back too short to be asked again.
  // 200 + REFINE_RESERVE_MS (60) + FINALIZE_RESERVE_MS (10) = WORK_DEADLINE_MS.
  const configured = Number(process.env.OPEN_ROUTER_SAVED_AUDIO_TIMEOUT_MS ?? 200000);
  return Math.max(1000, Math.min(configured, workDeadline - Date.now() - REFINE_RESERVE_MS));
}

async function withinDeadline<T>(operation: Promise<T>, deadline: number): Promise<T> {
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw new Error("The transcription request timed out before it could finish.");

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("The transcription request timed out before it could finish.")),
          remaining
        );
      })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function readTranscriptionBody(request: Request) {
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return { languageMode: undefined as unknown, speakerNames: [] as string[], fresh: false, translateOnly: false };
  }

  const body = await request.json().catch(() => ({}));
  if (!body || typeof body !== "object") {
    return { languageMode: undefined as unknown, speakerNames: [] as string[], fresh: false, translateOnly: false };
  }

  const rawSpeakerNames = "speakerNames" in body ? body.speakerNames : [];
  const speakerNames = Array.isArray(rawSpeakerNames)
    ? rawSpeakerNames
        .map((name) => (typeof name === "string" ? name.trim() : ""))
        .filter(Boolean)
        .slice(0, 100)
    : typeof rawSpeakerNames === "string"
      ? rawSpeakerNames
          .split(/[,，\n]/)
          .map((name) => name.trim())
          .filter(Boolean)
          .slice(0, 100)
      : [];

  return {
    languageMode: "languageMode" in body ? body.languageMode : undefined,
    speakerNames,
    fresh: "fresh" in body && body.fresh === true,
    translateOnly: "translateOnly" in body && body.translateOnly === true
  };
}
