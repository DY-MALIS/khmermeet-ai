import { z } from "zod";
import { buildSummaryPrompt } from "@/lib/ai/prompts/summaryPrompt";
import { buildSlideBulletsPrompt } from "@/lib/ai/prompts/slidePrompt";
import { buildTaskExtractionPrompt } from "@/lib/ai/prompts/taskExtractionPrompt";
import { buildSmartNotePrompt } from "@/lib/ai/prompts/smartNotePrompt";
import { buildMeetingQaPrompt, type AnswerVoice, type MeetingQaTurn } from "@/lib/ai/prompts/meetingQaPrompt";
import type { DocumentLanguageMode } from "@/lib/ai/prompts/languageInstruction";
import { hasTranscriptionPromptLeakage, hasUsableTranscript } from "@/lib/transcript-quality";
import { startOfTodayInCambodia } from "@/lib/meeting-analytics";

type TextPart = { text: string };

type OpenRouterErrorContext = {
  status: number;
  safeDetail: string;
  providerStatus?: string;
};

const DEFAULT_TEXT_MODEL = "openai/gpt-5.6-luna";
const DEFAULT_TRANSCRIPTION_MODEL_EN = "google/chirp-3";
const DEFAULT_TRANSCRIPTION_MODEL_KM = "google/chirp-3";

export class OpenRouterApiError extends Error {
  status: number;
  safeDetail: string;
  providerStatus?: string;

  constructor(message: string, context: OpenRouterErrorContext) {
    super(message);
    this.name = "OpenRouterApiError";
    this.status = context.status;
    this.safeDetail = context.safeDetail;
    this.providerStatus = context.providerStatus;
  }
}

const taskSchema = z.object({
  tasks: z.array(
    z.object({
      title: z.string().min(1),
      description: z.string().nullable().optional(),
      assigneeName: z.string().nullable().optional(),
      deadline: z.string().nullable().optional(),
      priority: z.enum(["low", "medium", "high"]).default("medium"),
      status: z.enum(["not_started", "in_progress", "completed"]).default("not_started"),
      sourceText: z.string().nullable().optional()
    })
  )
});

const smartNoteSchema = z.object({
  decisions: z.array(
    z.object({
      title: z.string().min(1),
      ownerName: z.string().nullable().optional(),
      deadline: z.string().nullable().optional(),
      sourceText: z.string().nullable().optional()
    })
  ).default([]),
  problems: z.array(z.string()).default([]),
  ideas: z.array(z.string()).default([]),
  questions: z.array(z.string()).default([])
});

const meetingQaSchema = z.object({
  answer: z.string().min(1),
  quote: z.string().nullable().optional(),
  speakerName: z.string().nullable().optional()
});

function getOpenRouterKey() {
  const key = (process.env.OPEN_ROUTER_API_KEY ?? process.env.OPENROUTER_API_KEY)?.trim().replace(/^["']|["']$/g, "");
  if (!key) throw new Error("OPEN_ROUTER_API_KEY is missing.");
  return key;
}

export function requestHeaders() {
  return {
    Authorization: `Bearer ${getOpenRouterKey()}`,
    "Content-Type": "application/json",
    "HTTP-Referer": process.env.NEXTAUTH_URL || "https://khmermeet-ai.vercel.app",
    "X-OpenRouter-Title": "KhmerMeet AI"
  };
}

function sanitizeDetail(detail: string) {
  return detail
    .replace(/sk-or-v1-[0-9A-Za-z_-]+/g, "[hidden-openrouter-key]")
    .replace(/Bearer\s+[^\s"']+/gi, "Bearer [hidden]")
    .slice(0, 1200);
}

function parseErrorContext(status: number, detail: string): OpenRouterErrorContext {
  let providerStatus: string | undefined;
  try {
    const payload = JSON.parse(detail) as { error?: { code?: string | number; type?: string } };
    providerStatus = String(payload.error?.type ?? payload.error?.code ?? "") || undefined;
  } catch {
    // Some providers return plain text.
  }
  return { status, safeDetail: sanitizeDetail(detail), providerStatus };
}

function errorMessage(status: number) {
  // 403 is also what OpenRouter returns once a key has spent its own limit
  // ("Key limit exceeded"), which is a different thing to fix than a key that
  // was typed wrong or revoked - confirmed live on this account, where the
  // old wording sent everyone checking whether the key was valid while the
  // account was simply out of allowance.
  if (status === 401 || status === 403) {
    return "OpenRouter refused the request: the API key is either wrong or has spent its limit. Check the key's spending limit and the account's credits.";
  }
  if (status === 402) return "OpenRouter credits are not available. Please add credits to the OpenRouter account.";
  if (status === 408 || status === 504) return "OpenRouter request timed out.";
  if (status === 429) return "OpenRouter rate limit was reached. Please try again shortly.";
  return `OpenRouter API error ${status}.`;
}

export type OpenRouterKeyStatus = {
  limit: number | null;
  usage: number | null;
  remaining: number | null;
  exhausted: boolean;
};

// What OpenRouter itself says about this key: its spending limit, what has
// been spent, and what is left. Free to ask (no model runs), so it is worth
// asking whenever transcription has come back with nothing - an exhausted
// key produces exactly the same empty result as a model that heard nothing,
// and confirmed live that those two were indistinguishable to the person
// pressing the button, who was told to press it again.
export async function checkOpenRouterKeyStatus(timeoutMs = 8000): Promise<OpenRouterKeyStatus | null> {
  if (!hasOpenRouterKey()) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch("https://openrouter.ai/api/v1/key", {
      headers: requestHeaders(),
      signal: controller.signal
    });
    if (!response.ok) {
      // 401/403 here means the key itself is refused rather than spent out.
      return response.status === 401 || response.status === 403
        ? { limit: null, usage: null, remaining: null, exhausted: true }
        : null;
    }
    const payload = (await response.json()) as {
      data?: { limit?: number | null; usage?: number | null; limit_remaining?: number | null };
    };
    const limit = payload.data?.limit ?? null;
    const usage = payload.data?.usage ?? null;
    const remaining = payload.data?.limit_remaining ?? null;
    return { limit, usage, remaining, exhausted: remaining !== null && remaining <= 0 };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function textModel() {
  return process.env.OPEN_ROUTER_TEXT_MODEL ?? DEFAULT_TEXT_MODEL;
}

export function transcriptionModel(language: "km" | "en" | "km-en" = "km") {
  const configured = process.env.OPEN_ROUTER_TRANSCRIBE_MODEL?.trim();
  const defaultModel = language === "en" ? DEFAULT_TRANSCRIPTION_MODEL_EN : DEFAULT_TRANSCRIPTION_MODEL_KM;
  if (!configured) return defaultModel;

  const normalized = configured.toLowerCase();
  const isTtsModel = normalized.includes("tts") || normalized.includes("text-to-speech");
  if (isTtsModel) return defaultModel;

  return configured;
}

export function hasOpenRouterKey() {
  return Boolean((process.env.OPEN_ROUTER_API_KEY ?? process.env.OPENROUTER_API_KEY)?.trim());
}

export async function generateOpenRouterContent(
  parts: TextPart[],
  // onTruncated fires when the model stopped because it hit max_tokens
  // rather than finishing its answer. Until this existed the response's
  // finish_reason was thrown away, so a cut-off answer was indistinguishable
  // from a complete one and every caller silently presented half a result -
  // the same failure has now been hit twice (summary regenerate losing its
  // last section, and translation losing the end of a summary), each time
  // patched by guessing a bigger max_tokens instead of noticing the cut.
  options: {
    model?: string;
    json?: boolean;
    temperature?: number;
    timeoutMs?: number;
    maxTokens?: number;
    onTruncated?: () => void;
  } = {}
) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Math.max(1000, options.timeoutMs ?? 55000));
  let response: Response;

  try {
    response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: requestHeaders(),
      signal: controller.signal,
      body: JSON.stringify({
        model: options.model ?? textModel(),
        messages: [{ role: "user", content: parts.map((part) => part.text).join("\n") }],
        temperature: options.temperature ?? (options.json ? 0.1 : 0.2),
        ...(options.maxTokens ? { max_tokens: options.maxTokens } : {}),
        ...(options.json ? { response_format: { type: "json_object" } } : {})
      })
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw new Error("OpenRouter request timed out.");
    throw error;
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new OpenRouterApiError(errorMessage(response.status), parseErrorContext(response.status, detail));
  }

  const payload = (await response.json()) as {
    choices?: Array<{
      finish_reason?: string;
      native_finish_reason?: string;
      message?: { content?: string | Array<{ type?: string; text?: string }> };
    }>;
  };
  const choice = payload.choices?.[0];
  // OpenRouter also passes the upstream provider's own reason through, and
  // providers spell this differently ("length", "max_tokens", "MAX_TOKENS"),
  // so match loosely rather than on one exact string.
  const finishReason = `${choice?.finish_reason ?? ""} ${choice?.native_finish_reason ?? ""}`.toLowerCase();
  if (/length|max_tokens|max tokens/.test(finishReason)) options.onTruncated?.();
  const content = choice?.message?.content;
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) return content.map((part) => part.text ?? "").join("\n").trim();
  return "";
}

function audioFormat(mimeType: string, filename: string) {
  const value = `${mimeType} ${filename}`.toLowerCase();
  if (value.includes("wav")) return "wav";
  if (value.includes("mpeg") || value.includes("mp3")) return "mp3";
  if (value.includes("flac")) return "flac";
  if (value.includes("m4a") || value.includes("mp4")) return "m4a";
  if (value.includes("ogg")) return "ogg";
  if (value.includes("aac")) return "aac";
  // LiveKit Egress HLS audio segments are MPEG-TS containers carrying AAC audio.
  if (value.includes("mp2t") || value.endsWith(".ts")) return "aac";
  return "webm";
}

export async function transcribeOpenRouterAudio(
  audio: Buffer,
  mimeType: string,
  filename: string,
  language: "km" | "en" | "km-en",
  timeoutMs = 55000
) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Math.max(1000, timeoutMs));
  let response: Response;

  try {
    const body: Record<string, unknown> = {
      model: transcriptionModel(language),
      temperature: 0,
      input_audio: {
        data: audio.toString("base64"),
        format: audioFormat(mimeType, filename)
      }
    };
    if (language !== "km-en") {
      body.language = language;
    }

    response = await fetch("https://openrouter.ai/api/v1/audio/transcriptions", {
      method: "POST",
      headers: requestHeaders(),
      signal: controller.signal,
      body: JSON.stringify(body)
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("OpenRouter transcription timed out. Please split long recordings into smaller parts.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    const message =
      response.status === 400
        ? "OpenRouter rejected the transcription request. Check that OPEN_ROUTER_TRANSCRIBE_MODEL is a valid OpenRouter STT model and that the audio format is supported, or remove that environment variable to use the default."
        : errorMessage(response.status);
    throw new OpenRouterApiError(message, parseErrorContext(response.status, detail));
  }

  const payload = (await response.json()) as {
    text?: string;
    transcript?: string;
    choices?: Array<{ message?: { content?: string | Array<{ type?: string; text?: string }> } }>;
  };
  if (typeof payload.text === "string") return payload.text.trim();
  if (typeof payload.transcript === "string") return payload.transcript.trim();
  const content = payload.choices?.[0]?.message?.content;
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) return content.map((part) => part.text ?? "").join("\n").trim();
  return "";
}

// Flash is the default listener to keep long-recording costs bounded. The
// newer 3.8 model supports audio at the same listed price as 3.7. A short
// Khmer sample returned speech in Khmer; a Whisper STT comparison returned
// unrelated Vietnamese text, so it is not a safe fallback for this use case.
const DEFAULT_TRANSCRIPTION_FALLBACK_MODEL = "google/gemini-3.8-flash";
const DEFAULT_TRANSCRIPTION_SAFETY_NET_MODEL = "google/gemini-3.7-flash";

export function multimodalTranscriptionModel() {
  return process.env.OPEN_ROUTER_TRANSCRIBE_FALLBACK_MODEL?.trim() || DEFAULT_TRANSCRIPTION_FALLBACK_MODEL;
}

export function multimodalTranscriptionSafetyNetModel() {
  return process.env.OPEN_ROUTER_TRANSCRIBE_SAFETY_NET_MODEL?.trim() || DEFAULT_TRANSCRIPTION_SAFETY_NET_MODEL;
}

function transcriptionChatPrompt(language: "km" | "en" | "km-en", speakerNames: string[] = [], singleSpeaker = false) {
  // "Keep the full name" is stated explicitly and separately from the
  // language-conversion rule below - confirmed live that a multi-word brand
  // name spoken mixed into Khmer speech (e.g. "ABA PayWay") can otherwise
  // come back with a trailing word silently dropped ("ABA Pay"), which
  // slips past every other quality check since the output is still fluent,
  // grammatical text.
  const properNounRule =
    "Multi-word proper names, brand names, and product names (e.g. company names, app names, payment providers) must be transcribed completely and exactly as spoken - never drop, shorten, or merge part of a multi-word name. For example, if the audio says \"ABA PayWay\", the transcript must say \"ABA PayWay\" in full, never a shortened \"ABA Pay\". These names can blend together at normal speaking speed - listen closely for every syllable of a name rather than assuming it ends where a natural word would.";
  const languageInstruction =
    language === "km"
      ? "Transcribe the speech into Khmer script, including spoken number words and their units, even if some words were spoken in English or another language - convert their meaning into modern, natural Khmer as used in Cambodia today. Do not use archaic, overly literary, or old-fashioned Khmer wording unless the speaker actually said it. Keep proper names, product names, URLs, and well-known acronyms in their original form (do not transliterate them into Khmer script)."
      : language === "en"
        ? "Transcribe the speech into English only, even if some words were spoken in Khmer or another language - convert their meaning into natural English. Keep proper names, product names, URLs, and well-known acronyms in their original form."
        : "The audio may contain both Khmer and English. Preserve each spoken phrase in the language it was actually spoken in - do not translate. Khmer speech must remain Khmer script. English speech must remain English. Do not translate Khmer speech into English to create a mixed transcript, and do not translate English speech into Khmer.";
  // Speaker names used to only reach the later text-only refine pass, which
  // can't re-listen to the audio - by then a misheard name (confirmed live:
  // "ដារ៉ា" heard as "តារា") is already locked into the transcript as wrong
  // text no amount of text-only cleanup can recover. Giving the model this
  // as a hint before it actually listens gives it a real chance to
  // recognize a name correctly from the audio itself.
  const knownSpeakerInstruction = speakerNames.length
    ? ` Known meeting participants: ${speakerNames.join(", ")}. Use a real participant name as the speaker label only when the audio or context makes that speaker identity clear. If you cannot confidently identify which participant is speaking, use Unknown Speaker: instead of guessing or assigning names by order. Do not force every audible voice onto the known-name list when the identity is uncertain.`
    : "";
  // Confirmed live on a real 402s Khmer recording: in English-only mode the
  // model returned the Khmer speech untranslated and started narrating its
  // own process into the transcript ("Let's transcribe chronologically:",
  // "(English translation/verbatim meaning)"). The verbatim/accuracy rules
  // below are written to stop paraphrasing, and the model resolves the
  // resulting conflict by refusing to translate at all. Translating modes
  // need to say plainly which rule wins - and that the output is still just
  // a transcript, not a comparison or a commentary.
  const translationPrecedence =
    language === "km-en"
      ? ""
      : `The selected output language is ${language === "km" ? "Khmer" : "English"} and translating into it is required. This outranks the verbatim rules below: those keep you from paraphrasing, dropping, or inventing content, but they never mean leaving speech in the language it was spoken in. Translate every spoken phrase into ${language === "km" ? "Khmer" : "English"}. Write the translated transcript only - never both languages side by side, never the original next to a translation, and never a note about what you are translating.`;
  const selfIntroductionInstruction =
    "If a speaker clearly introduces a name in the audio (for example Khmer phrases like \"ខ្ញុំឈ្មោះ ...\", \"ខ្ញុំជា ...\", or English phrases like \"my name is ...\", \"I am ...\", \"I'm ...\", \"this is ...\"), transcribe that introduced name accurately inside the spoken sentence. Do not promote an introduced name into a speaker label unless the user already provided that exact participant name as a known speaker. Do not invent or guess real names.";
  // Diarization guidance, mixed recordings only. Measured on a 7-minute
  // three-voice test recording built to resemble one phone on a meeting table
  // - two of the three voices deliberately similar, one of those quieter and
  // further from the microphone, pink noise throughout. Without this the model
  // returned 2 labels for 3 people, merged the two similar voices under one of
  // them, and put only 57% of sentences on the right speaker. Each rule below
  // is written against a specific way it failed: merging voices that sound
  // alike, deciding turns from the content rather than the sound, and
  // separating carefully at the start then giving up part way through.
  const speakerSeparationInstruction = singleSpeaker
    ? ""
    : "Separate the speakers by how each voice actually sounds - not by what is being said, not by who you expect to speak next, and not by assuming people take turns in order. Before writing anything, listen through the recording and decide how many distinct voices are present, using pitch, timbre, speaking rate, accent, and how near or far each voice is from the microphone. Give every distinct voice its own label and reuse that exact same label every time that voice speaks, from the first word of the recording to the last. Two people can sound similar: a similar pitch or accent does not make them the same person, so weigh the finer differences in timbre, rhythm, breathing, and distance before deciding that two stretches are the same voice, and never collapse several people into one label. A turn ends the moment the voice changes - never carry one speaker's turn across a change of voice, and never put two people's words inside the same turn, however short the interruption. Keep separating speakers just as carefully in the last minutes as in the first: do not start well and then stop labelling and run the remainder of the recording together under whichever speaker you were on. Write each speaker turn on its own line, starting that line with the speaker label and a colon - never put two speaker turns on the same line and never continue after a label on the line the previous speaker was on.";
  const accuracyInstruction =
    "The audio is the only source of truth. First focus on hearing and resolving the speech as clearly as possible, including quiet voices, distant voices, fast syllables, numbers, dates, names, and short backchannel phrases, before writing the transcript. Write what is actually spoken, in the way it is spoken; do not guess, paraphrase, summarize, polish, or translate unless the selected language mode explicitly requires translation. Keep false starts, repeated words, confirmations, questions, and short replies when they are actually spoken. Do not remove a word merely because it sounds informal, redundant, or grammatically awkward. For Khmer speech, preserve the speaker's meaning exactly; for English mixed into Khmer, follow the selected language mode precisely.";

  return [
    "You are a professional verbatim speech-to-text transcriber for a real meeting recording.",
    languageInstruction + knownSpeakerInstruction,
    ...(translationPrecedence ? [translationPrecedence] : []),
    properNounRule,
    selfIntroductionInstruction,
    accuracyInstruction,
    "Write every spoken number as words, including one, two, dates, phone numbers, money, and large amounts. For Khmer speech use Khmer number words exactly as heard, including units such as ពាន់, លាន, ប៊ីលាន, and ទ្រីលាន. Do not put Arabic digits 0-9 or Khmer numeral glyphs in spoken content. Keep each word and unit in the order heard; never calculate a total, shorten to B/M/K, or substitute a plausible value. Speaker label numbers are metadata, not spoken content.",
    "Every audible numeric phrase matters, including large money amounts in millions, billions, and trillions. Keep it at the exact point where it is spoken, even if nearby words are unclear. If a number cannot be heard clearly, write [unclear number] for that span; never silently omit it, infer its value, or invent missing words or units.",
    "Listen to the entire attached audio file from start to end and transcribe every audible word in chronological order, whether spoken or sung. Singing over background music is still a voice to transcribe. Ignore instrumental music, beats, and other non-vocal sounds; do not describe them or insert music markers. If a sung word is masked by music, use [unclear] for only that word instead of guessing from a familiar song or chorus.",
    "Work through the recording carefully before writing: replay a quiet, fast, or distant span in your mind and try to resolve it from the sound itself, including faint syllables and changes of voice. Trying harder means listening again - it never means reconstructing a word from context or repeating a nearby phrase to fill a quiet span.",
    "Every span of the recording ends in exactly one of three outcomes. Words you can make out: write them exactly as spoken. Speech you can hear but cannot make out after that effort: write [unclear] for that span - do not leave it out, and do not replace it with a plausible word. Stretches where nobody speaks: write nothing at all.",
    "Greetings, filler words, repeated words, side comments, short acknowledgements, incomplete phrases, and quiet replies are all speech: write the ones you can make out, and [unclear] where you can hear that someone spoke but not what they said.",
    "Never invent words from context. Never fill in a sentence because it would sound natural. If you cannot hear the exact word after careful listening, mark only that exact span as [unclear].",
    ...(speakerSeparationInstruction ? [speakerSeparationInstruction] : []),
    "If several people speak in the same minute, keep all speaker turns you can hear instead of returning only the clearest or longest speaker.",
    "Capture the speakers and words you can hear without merging different people's speech. Short interjections are speech too - write the ones you can make out, and [unclear] for the ones you cannot.",
    "When speakers overlap, separate each voice you can understand as its own turn in the closest chronological order. Listen carefully for both voices before using [unclear]; only the truly unintelligible words inside the overlap should become [unclear].",
    "Accuracy to the spoken audio is more important than fluency. Only write words you can actually hear in the audio.",
    "Never use general knowledge, grammar, context, or a likely meeting topic to decide what was said. The transcript must follow the sound, not an assumption.",
    "If the speaker says something unusual, informal, repeated, broken, or grammatically odd, keep it as spoken.",
    "Give a distant or quiet voice the same effort as a near one - low volume by itself is never a reason to give up on a word. When the sound still does not resolve after that effort, it is [unclear]: never turn room noise or an indistinct voice into plausible words.",
    "This is a literal transcription task, not a summary or translation task - do not skip, condense, paraphrase, polish, or rewrite the speaker's wording.",
    "Do not infer missing words from context, grammar, meeting topic, or speaker intent.",
    "Do not complete a sentence just because it sounds likely. If the exact words are not audible, mark only that unclear span as [unclear].",
    // Per-track chunks (client-mesh Server Rec, one file per participant's
    // own microphone) know in advance there is exactly one speaker - without
    // this, the model sometimes still hallucinates a "Speaker 2:" turn
    // inside a single continuous voice (confirmed live: a looping single-
    // speaker test clip came back with fabricated Speaker 1/Speaker 2
    // splits), which then shows up doubled-up under the real per-track
    // speaker label applied downstream.
    singleSpeaker
      ? speakerNames.length
        ? "This entire audio file is a single known speaker's own individual microphone track - there is exactly one speaker throughout. Do not add Speaker 1:, Speaker 2:, or any speaker labels - transcribe the speech as plain lines of text."
        : "This entire audio file is one speaker's own individual microphone track - there is exactly one speaker throughout. Do not add Speaker 1:, Speaker 2:, or real-name speaker labels - transcribe the speech as plain lines of text."
      : speakerNames.length
        ? "If multiple speakers are audible, split the transcript into separate speaker turns. Start each turn with the known participant name only when you can confidently identify that speaker; otherwise start it with Unknown Speaker:. Never guess a real name just because it appears in the participant list."
        : "If multiple speakers are audible, split the transcript into separate speaker turns. Start every turn with a generic speaker label such as Speaker 1:, Speaker 2:, etc. Do not use self-introduced names as speaker labels. If only one speaker is audible in this mixed recording, still label lines Speaker 1:.",
    "If a short phrase is inaudible or unclear, write [unclear] for that phrase only - never invent words.",
    "For quiet or distant speech, listen closely and write the words you can resolve, and [unclear] for the ones you cannot - not a fluent guess, and not silence. For noisy, overlapped, or muted speech, the same: [unclear] rather than a guess. Do not add any text for silence or non-speech sounds.",
    "If the audio contains no discernible spoken or sung words at all, respond with exactly: [no speech detected]",
    "Return the transcript text only - no title, no heading, no preamble, no explanation, no markdown formatting, and no commentary about the audio. Never write phrases like \"Verbatim transcript\", \"Here is the transcript\", or \"Transcript:\" unless those exact words were spoken in the audio."
  ].join(" ");
}

// Fallback transcription path using a general multimodal chat model instead of
// a narrow speech-only model. google/chirp-3 (the primary STT model) has been
// confirmed to hallucinate or reject requests on Khmer audio specifically; a
// large multimodal model has broader language understanding and is tried here
// when the primary result comes back empty/unusable, without replacing chirp-3
// as the default for audio that it already handles fine (e.g. English).
async function callMultimodalTranscription(
  model: string,
  audio: Buffer,
  mimeType: string,
  filename: string,
  language: "km" | "en" | "km-en",
  timeoutMs: number,
  speakerNames: string[],
  singleSpeaker: boolean,
  concisePrompt = false
) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Math.max(1000, timeoutMs));
  let response: Response;

  try {
    response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: requestHeaders(),
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 16000,
        // Transcription is an audio-grounded extraction task. Keep Gemini's
        // mandatory thinking at its lowest supported level so it spends the
        // function budget listening and returning the transcript instead of
        // doing unnecessary deliberation.
        reasoning: { effort: "minimal", exclude: true },
        // OpenRouter otherwise favours the cheapest healthy provider. Long
        // recordings are latency-sensitive, so use the provider with the
        // best current throughput to avoid exhausting Vercel's request limit.
        provider: { sort: "throughput" },
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: concisePrompt
                ? `Transcribe every audible spoken or sung word in this recording in chronological order, including vocals over music. Ignore instrumental music and beats; do not describe them. Keep Khmer words in Khmer script and English words in English. Do not translate, summarize, guess missing words from song context, or add commentary. Use [unclear] for vocal words you cannot understand. ${singleSpeaker ? "This is one speaker; return plain text without speaker labels." : "Put each speaker turn on a separate line with a consistent generic Speaker 1:, Speaker 2: label."} If there are no discernible spoken or sung words, return [no speech detected]. Return only the transcript.`
                : transcriptionChatPrompt(language, speakerNames, singleSpeaker) },
              {
                type: "input_audio",
                input_audio: {
                  data: audio.toString("base64"),
                  format: audioFormat(mimeType, filename)
                }
              }
            ]
          }
        ]
      })
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("OpenRouter transcription timed out. Please split long recordings into smaller parts.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new OpenRouterApiError(errorMessage(response.status), parseErrorContext(response.status, detail));
  }

  const payload = (await response.json()) as {
    choices?: Array<{
      finish_reason?: string;
      native_finish_reason?: string;
      message?: { content?: string | Array<{ type?: string; text?: string }> };
    }>;
  };
  const choice = payload.choices?.[0];
  const content = choice?.message?.content;
  const text = typeof content === "string" ? content : Array.isArray(content) ? content.map((part) => part.text ?? "").join("\n") : "";
  const trimmed = text.trim();
  if (!trimmed) {
    // Keep audio and transcript contents out of logs. These fields distinguish
    // a filtered/length-limited provider reply from an ordinary empty result.
    console.warn("OpenRouter audio completion was empty", {
      model,
      finishReason: choice?.finish_reason ?? null,
      nativeFinishReason: choice?.native_finish_reason ?? null,
      hasChoice: Boolean(choice)
    });
  }
  return trimmed === "[no speech detected]" || hasTranscriptionPromptLeakage(trimmed) ? "" : trimmed;
}

export async function transcribeOpenRouterAudioViaChat(
  audio: Buffer,
  mimeType: string,
  filename: string,
  language: "km" | "en" | "km-en",
  timeoutMs = 55000,
  speakerNames: string[] = [],
  singleSpeaker = false
) {
  // Callers size timeoutMs against their own serverless maxDuration budget
  // (e.g. 45s timeout inside a 60s function) - a naive second full-length
  // call for the safety-net retry below would blow past that budget and get
  // the function killed mid-flight. Instead both attempts share one overall
  // deadline: the retry only runs, and only for whatever time is actually
  // left, if the primary attempt returned quickly (an empty result from a
  // real timeout would already have thrown, not returned empty).
  const deadline = Date.now() + Math.max(1000, timeoutMs);
  const primaryModel = multimodalTranscriptionModel();
  const safetyNetModel = multimodalTranscriptionSafetyNetModel();
  // Reserve time for a simpler second listen. Some providers return an empty
  // completion for the long detailed prompt even when the audio has speech.
  const firstAttemptBudget = timeoutMs >= 30000 ? Math.max(15000, Math.floor(timeoutMs * 0.7)) : timeoutMs;
  let result = "";
  try {
    result = await callMultimodalTranscription(
      primaryModel,
      audio,
      mimeType,
      filename,
      language,
      Math.min(firstAttemptBudget, deadline - Date.now()),
      speakerNames,
      singleSpeaker
    );
  } catch (error) {
    // A provider timeout can recover with the shorter request. Auth, credit,
    // bad-request and rate-limit errors need to reach the caller unchanged.
    if (!(error instanceof OpenRouterApiError) || ![408, 500, 502, 503, 504].includes(error.status)) {
      if (!(error instanceof Error) || !error.message.includes("timed out")) throw error;
    }
  }
  if (hasUsableTranscript(result)) return result;

  const remaining = deadline - Date.now();
  if (remaining < 8000) return result;

  // Retry an empty answer without participant hints and with a short prompt.
  // This also works when no separate safety-net model was configured.
  return callMultimodalTranscription(
    safetyNetModel && safetyNetModel !== primaryModel ? safetyNetModel : primaryModel,
    audio,
    mimeType,
    filename,
    language,
    remaining,
    [],
    singleSpeaker,
    true
  );
}

export async function locateSpeakerVoiceExcerpts(audio: Buffer, labels: string[], transcript: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90000);
  try {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: requestHeaders(),
      signal: controller.signal,
      body: JSON.stringify({
        model: multimodalTranscriptionModel(),
        temperature: 0,
        max_tokens: 1500,
        reasoning: { effort: "minimal", exclude: true },
        response_format: { type: "json_object" },
        messages: [{ role: "user", content: [
          { type: "text", text: `Find clean, uninterrupted speech from each of these speaker labels in the attached audio: ${labels.join(", ")}. The transcript below uses those labels in chronological order. Return JSON only: {"speakers":{"Speaker 1":[{"start":12.0,"end":25.0}]}}. Times are seconds from the start of this audio. Give up to three nonoverlapping intervals per label, each 4-30 seconds, containing only that person's voice. Aim for at least 10 seconds of total speech per label. Omit a label if uncertain; never guess based on speaking order alone. Transcript excerpt:\n${transcript.slice(0, 8000)}` },
          { type: "input_audio", input_audio: { data: audio.toString("base64"), format: "m4a" } }
        ] }]
      })
    });
    if (!response.ok) throw new OpenRouterApiError(errorMessage(response.status), parseErrorContext(response.status, await response.text().catch(() => "")));
    const payload = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = payload.choices?.[0]?.message?.content ?? "";
    const parsed = JSON.parse(content) as { speakers?: Record<string, Array<{ start?: number; end?: number }>> };
    return parsed.speakers ?? {};
  } finally {
    clearTimeout(timeout);
  }
}

export async function refineOpenRouterTranscript(
  transcript: string,
  language: "km" | "en" | "km-en",
  speakerNames: string[] = [],
  timeoutMs = 55000,
  requireComplete = false
) {
  const clean = transcript.trim();
  if (!clean || !hasOpenRouterKey()) return clean;

  const languageInstruction =
    language === "km"
      ? "The selected output language is Khmer. Return Khmer script, including number words and units, using modern, natural Khmer as used in Cambodia today. If the raw transcript contains English or romanized Khmer, convert its meaning into natural Khmer. Do not rewrite into archaic, overly literary, or old-fashioned Khmer unless the speaker actually used that wording. Keep only proper names, product names, URLs, code terms, and well-known acronyms in their original form."
      : language === "en"
        ? "The selected output language is English. Return English only. If the raw transcript contains Khmer, translate its meaning into natural English. Keep proper names, product names, URLs, code terms, and well-known acronyms in their original form."
        : "The final transcript may contain Khmer and English. Keep each spoken phrase in its original language. Khmer phrases in the raw transcript must remain Khmer script, and English phrases must remain English. Never translate Khmer speech into English or English speech into Khmer in Khmer + English mode.";
  // The preservation rules further down ("keep the speaker's wording", "do
  // not add words that are not present") read as absolute, and confirmed
  // live they beat the translate instruction above: in English-only mode the
  // model returned Khmer input completely untouched on every attempt at
  // temperature 0. A translating mode has to say explicitly that those rules
  // govern meaning and detail, not the choice of language. Empty for
  // km-en, where preserving the original language is the whole point and
  // those rules are working correctly.
  const translationPrecedence =
    language === "km-en"
      ? ""
      : `Translation into ${language === "km" ? "Khmer" : "English"} is required in this mode and takes precedence over the wording rules below. Those rules govern meaning, detail, speaker turns, and ordering - they never permit leaving a phrase in the language it was spoken in. Every phrase must end up in ${language === "km" ? "Khmer" : "English"}, even though translating necessarily changes the words themselves.`;
  const speakerInstruction = speakerNames.length
    ? `Known speaker names: ${speakerNames.join(", ")}. Preserve any real speaker name that is already present. Convert generic numbered labels only when the mapping is clear from the raw transcript. If a label is unknown or uncertain, keep Unknown Speaker: instead of guessing a real name. Every spoken turn should start with a speaker label, but uncertain speakers must not be forced onto a known participant name. If there is only one known speaker, prefix each spoken line with that speaker name.`
    : "Preserve generic Speaker 1, Speaker 2, and Unknown Speaker labels. No participant names were verified for this recording, so do not create or infer a person's name as a speaker label. A name spoken inside a sentence stays inside that sentence; it does not identify the voice. Do not rename a generic speaker even if a speaker seems to introduce themselves.";

  const prompt = [
    "You are a careful meeting transcript proofreader.",
    "Clean the raw speech-to-text output into a readable meeting transcript.",
    languageInstruction,
    ...(translationPrecedence ? [translationPrecedence] : []),
    speakerInstruction,
    "Rules:",
    "- Do not summarize.",
    "- Do not add new facts, decisions, or tasks.",
    "- Do not add words that are not present in the raw transcript.",
    "- Do not complete unclear or broken sentences from context.",
    "- Keep speaker labels at the start of each spoken turn: Name: spoken text.",
    "- Do not combine different speakers into one paragraph.",
    "- For Khmer mode, normalize every clear spoken phrase into Khmer script only.",
    "- For English mode, normalize every clear spoken phrase into English only.",
    "- For Khmer + English mode, preserve each clear phrase in the language that was spoken: Khmer stays Khmer script; English stays English.",
    "- In Khmer + English mode, do not translate Khmer sentences into English to make the transcript mixed. A mixed transcript means mixed because the speakers actually used both languages.",
    "- Standard Khmer writing does not put spaces between the words of a sentence (only between separate phrases/clauses, around numerals, and around embedded English/Latin terms). The raw transcript below was produced by a speech recognizer that space-separates every syllable/word - rejoin those into normal, correctly-spaced Khmer script rather than copying its spacing.",
    "- Keep the speaker's wording and word order as close as possible to the raw transcript.",
    "- Do not rewrite awkward, informal, repeated, or broken speech into a polished sentence.",
    "- Preserve all real vocal content, including spoken words, sung lyrics, repeated chorus lines, short replies, hesitations, corrections, names, numbers, dates, and question endings. Do not add instrumental sounds or descriptions of music.",
    "- Write every spoken number as words in the selected output language, including small numbers and million, billion, or trillion amounts. Preserve number words and units from the raw transcript in their original order. If the raw transcript contains digits, spell their explicit value as words; spell leading-zero sequences digit by digit. Do not guess an unclear value, abbreviate large units as B/M/K, or put numeral glyphs in spoken content. Keep nonnumeric uses of words such as 'one' or 'មួយ' as words.",
    "- Treat [unclear] as evidence from the audio; preserve it exactly and do not replace it with a guessed phrase.",
    "- Multi-word proper/product/brand names (e.g. company names, app names, payment providers) must stay complete and exact - never drop, shorten, merge, or transliterate part of a multi-word name. If the raw transcript already has the full name (e.g. \"ABA PayWay\"), never shorten it (e.g. to \"ABA Pay\") even if it looks redundant.",
    "- Remove hallucinated words, timestamp-only lines, and obvious non-speech boilerplate. Keep repeated words or lines when they are sung or spoken in the raw transcript, including a repeated chorus. [unclear] is the transcriber's record that a voice could not be made out, so keep every one of them.",
    "- If a phrase is unclear, write [unclear] instead of guessing.",
    "- Return transcript text only.",
    "",
    "Raw transcript:",
    clean
  ].join("\n");

  // Cleanup output should never be much longer than the raw input it's
  // rejoining - without a cap, a large or repetitive chunk (confirmed live:
  // a real ~30k-char chunk from a looping test call never returned at all,
  // even given 100s) can send the model into a very long or runaway
  // completion that blows the request's own timeout regardless how
  // generous it is. ~1 token per 2 raw chars is already generous headroom
  // over the input length.
  const maxTokens = Math.min(16000, Math.max(1000, Math.ceil(clean.length / 2) + 500));

  let truncated = false;
  const result = await generateOpenRouterContent([{ text: prompt }], {
    model: textModel(),
    temperature: 0,
    timeoutMs,
    maxTokens,
    onTruncated: () => { truncated = true; }
  });
  if (requireComplete && (truncated || !result.trim())) {
    throw new Error("Translation was incomplete. Please retry transcription.");
  }
  return result;
}

// Detects real names from explicit self-introductions (e.g. "ខ្ញុំឈ្មោះ...",
// "my name is...") so a recording can be labeled without the user typing
// participant names first. Deliberately narrow and separate from the main
// refine pass: an earlier attempt at asking one model call to both detect
// AND consistently relabel a whole transcript in one shot produced a
// confirmed-live wrong-attribution (a line was relabeled with a name that
// belonged to a *different* speaker) - worse than the generic "Speaker 1"
// label it replaced.
//
// Returns a sparse label -> name map (e.g. {3: "អារ៉ាស់"}), not one entry
// per generic label seen. Used to originally require every single label in
// the transcript to have a confident name before returning anything, on the
// theory that a partial map couldn't be represented by the "known speaker
// names, assign by first-seen order" positional mechanism elsewhere in this
// file. Confirmed live that's too conservative in practice: a meeting
// facilitator who never states their own name (common - they're asking
// *other* people to introduce themselves) silently discarded five other
// speakers' correctly self-introduced names along with it, every single
// time, deterministically. The caller now substitutes each confident label
// directly into the transcript text instead of routing through that
// positional array, so a genuinely partial map is safe: an unintroduced
// speaker just keeps their generic "Speaker N:" label rather than getting
// forced onto a name that was never theirs.
export async function detectSelfIntroducedSpeakerNames(
  transcript: string,
  timeoutMs = 20000
): Promise<Record<number, string>> {
  if (!hasOpenRouterKey()) return {};
  const clean = transcript.trim();
  if (!clean) return {};

  const labelMatches = [...clean.matchAll(/^\s*Speaker\s+(\d+)\s*:/gim)];
  const labelNumbers = [...new Set(labelMatches.map((match) => Number(match[1])))].sort((a, b) => a - b);
  // Nothing to relabel - either already has real names, or no generic
  // labels at all (e.g. a single continuous voice with no speaker prefix).
  if (!labelNumbers.length) return {};

  const prompt = [
    "You are given a raw meeting transcript that uses generic speaker labels: Speaker 1, Speaker 2, etc.",
    "For each generic label, check whether that exact speaker clearly states their own name as a self-introduction somewhere in their lines - for example Khmer phrases like \"ខ្ញុំឈ្មោះ...\", \"ខ្ញុំជា...\", or English phrases like \"my name is...\", \"I am...\", \"I'm...\", \"this is...\".",
    "Only report a name when it is explicitly and unambiguously self-introduced by that speaker. Never guess a name from role, topic, tone, or how someone is addressed by another speaker.",
    "If a label's self-introduction is missing, unclear, contradictory (introduces more than one different name), or you are not confident, omit that label entirely rather than guessing - it is completely normal and expected for some labels (e.g. a facilitator who only asks questions) to have no self-introduction at all.",
    `The generic labels present in this transcript are: ${labelNumbers.map((n) => `Speaker ${n}`).join(", ")}.`,
    "Return only a JSON object whose keys are exactly those generic labels (only the ones you are confident about - omit any label with no self-introduction) and whose values are the introduced name, for example {\"Speaker 1\": \"ដារ៉ា\"}. Return {} if none are confident.",
    "",
    "Transcript:",
    clean
  ].join("\n");

  try {
    const raw = await generateOpenRouterContent([{ text: prompt }], {
      model: textModel(),
      json: true,
      temperature: 0,
      timeoutMs,
      maxTokens: 500
    });
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const detected: Record<number, string> = {};
    for (const [label, name] of Object.entries(parsed)) {
      const match = label.trim().match(/^Speaker\s+(\d+)$/i);
      if (!match || typeof name !== "string") continue;
      const labelNumber = Number(match[1]);
      if (!labelNumbers.includes(labelNumber)) continue;
      const trimmedName = name.trim();
      if (!trimmedName || trimmedName.length > 60) continue;
      detected[labelNumber] = trimmedName;
    }
    return detected;
  } catch {
    return {};
  }
}

function fallbackSummary(transcript: string) {
  return `Meeting overview\n${transcript.slice(0, 500)}\n\nNext steps\n- Review the transcript and create action items.`;
}

function fallbackTasks(transcript: string) {
  const sentence = transcript.split(/[.!?\n]/).map((item) => item.trim()).find(Boolean);
  if (!sentence) return [];
  return [{
    title: "Review meeting action",
    description: sentence,
    assigneeName: null,
    deadline: null,
    priority: "medium" as const,
    status: "not_started" as const,
    sourceText: sentence
  }];
}

function parseJsonObject(raw: string) {
  return JSON.parse(raw.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim() || "{\"tasks\":[]}");
}

export async function generateMeetingSummary(transcript: string, language: DocumentLanguageMode = "km") {
  if (!transcript.trim()) throw new Error("Transcript is empty.");
  if (!hasOpenRouterKey()) return fallbackSummary(transcript);
  return generateOpenRouterContent([{ text: buildSummaryPrompt(transcript, language) }], { temperature: 0.2 });
}

export async function generateSlideBullets(summary: string, language: DocumentLanguageMode = "km") {
  if (!summary.trim()) throw new Error("Summary is empty.");
  if (!hasOpenRouterKey()) return summary;
  return generateOpenRouterContent([{ text: buildSlideBulletsPrompt(summary, language) }], {
    temperature: 0.2,
    timeoutMs: 45000,
    maxTokens: 1200
  });
}

// Belt and suspenders: never trust the model's date math alone. A deadline
// earlier than the meeting's own calendar day (Asia/Phnom_Penh) is never
// valid, however it was produced - drop it instead of saving a stale date
// no one asked for.
export function clampTaskDeadline(rawDeadline: string | null | undefined, meetingDate: Date) {
  if (!rawDeadline) return null;
  const parsed = new Date(rawDeadline);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.getTime() < startOfTodayInCambodia(meetingDate).getTime() ? null : rawDeadline;
}

export async function extractMeetingTasks(transcript: string, language: DocumentLanguageMode = "km", meetingDate: Date = new Date()) {
  if (!transcript.trim()) throw new Error("Transcript is empty.");
  if (!hasOpenRouterKey()) return fallbackTasks(transcript);
  const raw = await generateOpenRouterContent([{ text: buildTaskExtractionPrompt(transcript, language, meetingDate) }], {
    json: true,
    temperature: 0.1
  });
  const tasks = taskSchema.parse(parseJsonObject(raw)).tasks;
  return tasks.map((task) => ({ ...task, deadline: clampTaskDeadline(task.deadline, meetingDate) }));
}

export async function extractMeetingSmartNote(transcript: string, language: DocumentLanguageMode = "km") {
  if (!transcript.trim()) throw new Error("Transcript is empty.");
  if (!hasOpenRouterKey()) return { decisions: [], problems: [], ideas: [], questions: [] };
  const raw = await generateOpenRouterContent([{ text: buildSmartNotePrompt(transcript, language) }], {
    json: true,
    temperature: 0.1
  });
  return smartNoteSchema.parse(JSON.parse(raw.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim() || "{}"));
}

export async function answerMeetingQuestion(
  transcript: string,
  question: string,
  history: MeetingQaTurn[] = [],
  timeoutMs?: number,
  voice: AnswerVoice = "female"
) {
  if (!transcript.trim()) throw new Error("Transcript is empty.");
  if (!question.trim()) throw new Error("Question is empty.");
  if (!hasOpenRouterKey()) throw new Error("OPEN_ROUTER_API_KEY is missing.");
  const raw = await generateOpenRouterContent([{ text: buildMeetingQaPrompt(transcript, question, history, voice) }], {
    json: true,
    temperature: 0.1,
    timeoutMs
  });
  return meetingQaSchema.parse(JSON.parse(raw.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim() || "{}"));
}

// The only OpenRouter models that speak are gpt-audio and gpt-audio-mini. In
// a live Khmer comparison (audio transcribed back, letters compared) the full
// model misread ~2.5% of letters against ~5% for mini, at ~$0.03 vs ~$0.0014
// per 20-second answer. Browsers with a native Khmer voice (Edge) skip this
// entirely - see components/meeting-ask-chat.tsx.
const DEFAULT_SPEECH_MODEL = "openai/gpt-audio";
const SPEECH_SAMPLE_RATE = 24000;

export function speechModel() {
  return process.env.OPEN_ROUTER_SPEECH_MODEL?.trim() || DEFAULT_SPEECH_MODEL;
}

// OpenAI returns streamed audio as raw 16-bit mono PCM at 24 kHz with no
// container, which a browser <audio> element cannot play - wrap it in a WAV
// header so the client gets an ordinary playable file.
function pcm16ToWav(pcm: Buffer) {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(SPEECH_SAMPLE_RATE, 24);
  header.writeUInt32LE(SPEECH_SAMPLE_RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

// Share of characters that differ between two texts (0 = identical),
// ignoring spacing and punctuation.
function textDifference(expected: string, actual: string) {
  const normalize = (value: string) => [...value.toLowerCase().replace(/[\s\p{P}\u17D4-\u17DA]/gu, "")];
  const a = normalize(expected);
  const b = normalize(actual);
  if (!a.length) return b.length ? 1 : 0;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = current;
  }
  return previous[b.length] / a.length;
}

async function requestSpeech(text: string, voice: string, signal: AbortSignal) {
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: requestHeaders(),
    signal,
    body: JSON.stringify({
      model: speechModel(),
      modalities: ["text", "audio"],
      audio: { voice, format: "pcm16" },
      stream: true,
      temperature: 0.6,
      messages: [
        {
          role: "system",
          content:
            "You are a text-to-speech voice. Read the user's message aloud exactly as written, word for word, in the language it is written in - Khmer text must be spoken in Khmer, English text in English. Do not answer it, reply to it, translate it, summarize it, or add any words before or after it."
        },
        { role: "user", content: text }
      ]
    })
  });
  if (!response.ok || !response.body) {
    const detail = await response.text().catch(() => "");
    throw new OpenRouterApiError(errorMessage(response.status), parseErrorContext(response.status, detail));
  }

  const chunks: Buffer[] = [];
  let spoken = "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    pending += decoder.decode(value, { stream: true });
    const lines = pending.split("\n");
    pending = lines.pop() ?? "";
    for (const line of lines) {
      const data = line.trim().replace(/^data:\s*/, "");
      if (!data || data === "[DONE]" || data.startsWith(":")) continue;
      try {
        const event = JSON.parse(data) as { choices?: Array<{ delta?: { audio?: { data?: string; transcript?: string } } }> };
        const audio = event.choices?.[0]?.delta?.audio;
        if (audio?.data) chunks.push(Buffer.from(audio.data, "base64"));
        if (audio?.transcript) spoken += audio.transcript;
      } catch {
        // Keep-alive comments and partial frames are not audio.
      }
    }
  }
  return { pcm: Buffer.concat(chunks), spoken };
}

// Reads an answer aloud. Browser speechSynthesis has no Khmer voice on
// Windows, iPhone, or most Android phones, so a Khmer answer would be silent
// for nearly everyone - the audio is generated server-side instead.
//
// The voice model is a chat model, not a pure reader: in live testing it
// sometimes added sentences of its own or replied to the text in English
// ("Sure, I understand..."). It also returns a transcript of what it said,
// so audio whose words do not match the answer is retried once and then
// refused rather than played.
export async function synthesizeSpeech(text: string, timeoutMs = 50000, gender: "female" | "male" = "female") {
  // marin and cedar read Khmer most clearly on gpt-audio; alloy and cedar
  // were the clearest pair on gpt-audio-mini, and mini has no marin voice.
  const voice = gender === "male" ? "cedar" : speechModel().endsWith("-mini") ? "alloy" : "marin";
  const clean = text.trim();
  if (!clean) throw new Error("Nothing to read aloud.");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Math.max(1000, timeoutMs));
  try {
    for (let attempt = 1; attempt <= 2; attempt++) {
      const { pcm, spoken } = await requestSpeech(clean, voice, controller.signal);
      if (!pcm.length) throw new Error("The voice model returned no audio.");
      if (!spoken.trim() || textDifference(clean, spoken) <= 0.3) return pcm16ToWav(pcm);
    }
    throw new Error("The voice did not read the answer as written.");
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw new Error("OpenRouter request timed out.");
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

// Google's Gemini TTS through OpenRouter's text-to-speech endpoint. The owner
// judged every gpt-audio voice and Edge's Microsoft voices unclear or flat;
// Gemini read the test answers with no misheard letters for most voices, an
// independent OpenAI model rated it native Khmer, 9-10/10 human, and the
// owner confirmed it speaks clearly. ~$0.001 per sentence. It only returns
// raw 24 kHz PCM, and style instructions in the text get read out loud, so
// the answer's own wording carries the conversational tone.
const DEFAULT_TTS_MODEL = "google/gemini-3.8-flash-tts";

export function ttsModel() {
  return process.env.OPEN_ROUTER_TTS_MODEL?.trim() || DEFAULT_TTS_MODEL;
}

export async function synthesizeGeminiSpeech(text: string, gender: "female" | "male" = "female", timeoutMs = 30000) {
  const clean = text.trim();
  if (!clean) throw new Error("Nothing to read aloud.");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Math.max(1000, timeoutMs));
  try {
    const response = await fetch("https://openrouter.ai/api/v1/audio/speech", {
      method: "POST",
      headers: requestHeaders(),
      signal: controller.signal,
      body: JSON.stringify({
        model: ttsModel(),
        input: clean,
        // Chosen by the owner by ear from the Khmer samples.
        voice: gender === "male" ? "Achird" : "Aoede",
        response_format: "pcm"
      })
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new OpenRouterApiError(errorMessage(response.status), parseErrorContext(response.status, detail));
    }
    const pcm = Buffer.from(await response.arrayBuffer());
    if (pcm.length < 4800) throw new Error("The voice model returned no audio.");
    return pcm16ToWav(pcm);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw new Error("OpenRouter request timed out.");
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
