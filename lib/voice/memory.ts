import { prisma } from "@/lib/prisma";
import { decodeToPcm16k } from "@/lib/ffmpeg";
import { voiceRecognitionExcerpt } from "@/lib/ffmpeg";
import { locateSpeakerVoiceExcerpts } from "@/lib/ai/openrouter";
import { isPlaceholderParticipantName, loadStoredAudioBytes } from "@/lib/storage";
import { combineVoiceprints, cosine, matchVoice, MIN_SPEECH_SECONDS, speechOnly, speechSeconds, voiceprint } from "./voiceprint";

// Voice memory: each account remembers the people heard in its meetings,
// so a returning voice can be named in a later meeting without them saying
// their name again. Only voiceprints (numbers) are stored, never audio.

// How much of a recording to decode while looking for a minute of speech.
const DECODE_SECONDS = 15 * 60;
// A new sample under a name it does not sound like is not merged in: it is
// more likely someone else on that device, echo, or two people sharing a
// name than the same person - and one bad sample would blur the voice used
// to recognise them from then on.
const SAME_PERSON_FLOOR = 0.45;

export type LearnResult =
  | { learned: true; name: string; seconds: number }
  | { learned: false; reason: "not-enough-speech" | "does-not-match-name" | "sounds-like-someone-else"; detail?: string };

function personKey(name: string) {
  return name.trim().toLocaleLowerCase();
}

// Everyone this account remembers, one combined voiceprint each.
export async function rememberedVoices(ownerId: string) {
  const samples = await prisma.voiceSample.findMany({
    where: { ownerId },
    select: { name: true, voiceprint: true, seconds: true, createdAt: true },
    orderBy: { createdAt: "asc" }
  });
  const people = new Map<string, { name: string; samples: typeof samples }>();
  for (const sample of samples) {
    const key = personKey(sample.name);
    const person = people.get(key) ?? { name: sample.name, samples: [] };
    person.name = sample.name; // latest spelling wins
    person.samples.push(sample);
    people.set(key, person);
  }
  return [...people.values()].map((person) => ({
    name: person.name,
    voiceprint: combineVoiceprints(person.samples),
    seconds: person.samples.reduce((total, sample) => total + sample.seconds, 0),
    samples: person.samples.length
  }));
}

// Learns (or refreshes) one person's voice from a recording of them alone,
// e.g. a call participant's own microphone track.
export async function learnVoiceFromRecording(input: {
  ownerId: string;
  name: string;
  audioUrl: string;
  meetingId: string | null;
  source: "call" | "intro" | "named";
  sourceKey: string;
}): Promise<LearnResult> {
  const { bytes } = await loadStoredAudioBytes(input.audioUrl);
  return learnVoiceFromBytes({ ...input, bytes });
}

// Same as learnVoiceFromRecording, for a caller that already has the audio
// decoded in memory (e.g. one egress segment just downloaded for
// transcription) - skips the redundant round-trip through storage.
export async function learnVoiceFromBytes(input: {
  ownerId: string;
  name: string;
  bytes: Buffer;
  meetingId: string | null;
  source: "call" | "intro" | "named";
  sourceKey: string;
}): Promise<LearnResult> {
  const name = input.name.trim();
  const speech = speechOnly(await decodeToPcm16k(input.bytes, DECODE_SECONDS));
  const seconds = speechSeconds(speech);
  if (seconds < MIN_SPEECH_SECONDS) return { learned: false, reason: "not-enough-speech", detail: `${seconds.toFixed(1)}s` };

  const voice = await voiceprint(speech);
  const others = await rememberedVoices(input.ownerId);
  const same = others.find((person) => personKey(person.name) === personKey(name));
  if (same && cosine(voice, same.voiceprint) < SAME_PERSON_FLOOR) {
    return { learned: false, reason: "does-not-match-name", detail: cosine(voice, same.voiceprint).toFixed(2) };
  }
  const closest = matchVoice(voice, others.filter((person) => personKey(person.name) !== personKey(name)));
  if (closest) return { learned: false, reason: "sounds-like-someone-else", detail: `${closest.name} ${closest.score.toFixed(2)}` };

  await prisma.voiceSample.upsert({
    where: { ownerId_sourceKey: { ownerId: input.ownerId, sourceKey: input.sourceKey } },
    create: {
      ownerId: input.ownerId,
      name,
      meetingId: input.meetingId,
      source: input.source,
      sourceKey: input.sourceKey,
      voiceprint: Array.from(voice),
      seconds
    },
    update: { name, voiceprint: Array.from(voice), seconds }
  });
  return { learned: true, name, seconds };
}

// The remembered person this speech belongs to, if anyone is a clear match.
export async function recogniseVoice(
  ownerId: string,
  speech: Float32Array,
  knownPeople?: Awaited<ReturnType<typeof rememberedVoices>>
) {
  if (speechSeconds(speech) < MIN_SPEECH_SECONDS) return null;
  const people = knownPeople ?? await rememberedVoices(ownerId);
  if (!people.length) return null;
  return matchVoice(await voiceprint(speech), people);
}

export async function recogniseVoiceFromRecording(
  ownerId: string,
  audioUrl: string,
  knownPeople?: Awaited<ReturnType<typeof rememberedVoices>>
) {
  const people = knownPeople ?? await rememberedVoices(ownerId);
  if (!people.length) return null;
  const { bytes } = await loadStoredAudioBytes(audioUrl);
  return recogniseVoice(ownerId, speechOnly(await decodeToPcm16k(bytes, DECODE_SECONDS)), people);
}

export async function recogniseMixedRecordingSpeakers(ownerId: string, audioUrl: string, transcript: string) {
  const labels = [...new Set(transcript.match(/^\s*(?:Speaker\s+\d+|Woman|Man|Female|Male)(?=\s*:)/gim)?.map((label) => label.trim()) ?? [])].slice(0, 12);
  if (!labels.length) return new Map<string, string>();
  const people = await rememberedVoices(ownerId);
  if (!people.length) return new Map<string, string>();

  const { bytes } = await loadStoredAudioBytes(audioUrl);
  const excerpt = await voiceRecognitionExcerpt(bytes);
  const ranges = await locateSpeakerVoiceExcerpts(excerpt, labels, transcript);
  const pcm = await decodeToPcm16k(excerpt, 15 * 60);
  const names = new Map<string, string>();
  const usedNames = new Set<string>();
  for (const label of labels) {
    const intervals = Array.isArray(ranges[label]) ? ranges[label].slice(0, 3) : [];
    const pieces: Float32Array[] = [];
    let total = 0;
    for (const interval of intervals) {
      const start = Number(interval.start);
      const end = Number(interval.end);
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end - start < 4 || end - start > 30 || end * 16000 > pcm.length) continue;
      const piece = pcm.subarray(Math.floor(start * 16000), Math.floor(end * 16000));
      pieces.push(piece);
      total += piece.length;
    }
    if (!pieces.length) continue;
    const combined = new Float32Array(total);
    let offset = 0;
    for (const piece of pieces) { combined.set(piece, offset); offset += piece.length; }
    const speech = speechOnly(combined);
    if (speechSeconds(speech) < MIN_SPEECH_SECONDS) continue;
    const match = matchVoice(await voiceprint(speech), people);
    if (match && !usedNames.has(personKey(match.name))) {
      names.set(label, match.name);
      usedNames.add(personKey(match.name));
    }
  }
  return names;
}

// After a call, each participant's own microphone track is a clean sample of
// one known person (the name they joined with). Learned in the background;
// a failure here never affects the call's transcript.
export async function learnCallParticipantVoice(segmentId: string) {
  const segment = await prisma.meetingTranscriptSegment.findUnique({
    where: { id: segmentId },
    select: { id: true, meetingId: true, speakerName: true, audioUrl: true, meeting: { select: { createdById: true } } }
  });
  const name = segment?.speakerName?.trim();
  if (!segment?.audioUrl || !name || isPlaceholderParticipantName(name)) return null;
  return learnVoiceFromRecording({
    ownerId: segment.meeting.createdById,
    name,
    audioUrl: segment.audioUrl,
    meetingId: segment.meetingId,
    source: "call",
    sourceKey: `segment:${segment.id}`
  });
}

export async function backfillVoicesFromEarlierCalls(ownerId: string, excludeMeetingId: string) {
  const segments = await prisma.meetingTranscriptSegment.findMany({
    where: {
      meeting: { createdById: ownerId },
      meetingId: { not: excludeMeetingId },
      audioUrl: { not: null },
      speakerName: { not: null }
    },
    select: { id: true, speakerName: true },
    orderBy: { createdAt: "desc" },
    take: 20
  });
  const attempted = new Set<string>();
  for (const segment of segments) {
    const name = segment.speakerName?.trim();
    if (!name || isPlaceholderParticipantName(name) || attempted.has(personKey(name))) continue;
    attempted.add(personKey(name));
    await learnCallParticipantVoice(segment.id).catch(() => null);
    if (attempted.size >= 4) break;
  }
}
