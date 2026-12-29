"use client";

import { AlertCircle, CheckCircle2, Loader2, Wand2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { readJsonResponse } from "@/lib/read-json-response";
import { useBilingualText } from "@/lib/display-language";

type LanguageMode = "km" | "en" | "km-en";

type TranscribeAudioButtonProps = {
  meetingId: string;
  hasTranscript?: boolean;
  hasUnfinishedTranscription?: boolean;
  initialLanguageMode?: LanguageMode;
  currentTranscript?: string;
  speakerNames?: string[];
  autoStart?: boolean;
  onTranscribed?: (transcript: string) => void;
  durationSeconds?: number | null;
};

// Upper bound on how many times the browser will ask the server to continue.
// A five-hour meeting has up to 150 two-minute windows (or 75 four-minute
// windows). In the slowest case a request may complete only one.
// The no-progress check below still stops a stuck recording promptly.
// A few bounded passes can finish a long recording, but repeatedly sending
// the same underfilled window is costly and leaves the UI spinning after text
// is already visible. The user can explicitly resume another pass later.
function maxTranscriptionPasses(durationSeconds: number | null) {
  // Each request is bounded by the serverless runtime. Several hours of
  // audio cannot fit in two requests even when its windows run in parallel.
  // Stop on no progress below, and keep a hard ceiling against repeated
  // provider calls for unusually difficult audio.
  return Math.min(24, Math.max(2, Math.ceil((durationSeconds ?? 0) / (4 * 60 * 3))));
}

export function TranscribeAudioButton({
  meetingId,
  hasTranscript = false,
  hasUnfinishedTranscription = false,
  initialLanguageMode = "km-en",
  currentTranscript = "",
  speakerNames = [],
  autoStart = false,
  onTranscribed,
  durationSeconds = null
}: TranscribeAudioButtonProps) {
  const t = useBilingualText();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [recognizing, setRecognizing] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [currentPass, setCurrentPass] = useState(1);
  const autoStartedRef = useRef(false);
  // Preserve the meeting's selected output language when an unfinished
  // recording is resumed after a page reload.
  const [languageMode, setLanguageMode] = useState<LanguageMode>(initialLanguageMode);
  const [processingMode, setProcessingMode] = useState<"resume" | "fresh">(
    hasTranscript && !hasUnfinishedTranscription ? "fresh" : "resume"
  );

  const transcribe = useCallback(async () => {
    setPending(true);
    setElapsedSeconds(0);
    setCurrentPass(1);
    setMessage("");
    setError("");
    const startedAt = Date.now();
    const progressTimer = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    try {
      // A long recording needs more than one request: the server finishes as
      // many windows as its own time limit allows, keeps them, and continues
      // from there next time. Keep asking until the meeting is complete
      // rather than making someone press the button once per window.
      let pass = 1;
      let previousLength = 0;
      let previousSavedChunks = 0;
      let previousCompletedSubwindows = 0;
      let nextTranscript = "";
      let stillPartial = false;
      let partialMessage = "";
      let completeMessage = "";
      let freshPending = processingMode === "fresh";
      const passLimit = maxTranscriptionPasses(durationSeconds);
      for (;;) {
        // A second pass must resume the newly saved windows, not clear them.
        const fresh = freshPending;
        freshPending = false;
        const response = await fetch(`/api/meetings/${meetingId}/transcribe`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ languageMode, fresh })
        });
        const data = await readJsonResponse<{ transcript?: string; error?: string; code?: string; message?: string; partial?: boolean; savedChunks?: number; completedSubwindows?: number }>(response);
        if (!response.ok) throw new Error(data.error ?? t("មិនអាចបំលែងសំឡេងជាអក្សរបានទេ។", "Could not transcribe audio."));
        if (fresh && data.partial) setProcessingMode("resume");
        nextTranscript = typeof data.transcript === "string" ? data.transcript.trim() : "";
        if (!nextTranscript) {
          throw new Error(t("ការបំលែងសំឡេងបានបញ្ចប់ ប៉ុន្តែមិនមានអត្ថបទនិយាយ។ សូមសាកម្ដងទៀតដោយប្រើសំឡេងច្បាស់ជាងនេះ។", "Transcription finished, but no speech text was returned. Please try again with clearer audio."));
        }
        onTranscribed?.(nextTranscript);
        if (!data.partial) {
          completeMessage = data.message ?? "";
          stillPartial = false;
          break;
        }
        partialMessage = data.message ?? "";
        if (data.code === "SPEAKER_LABELS_MISSING") {
          stillPartial = true;
          break;
        }
        // A pass that adds nothing means continuing would only spend the same
        // money again on the same windows for the same result.
        const madeProgress =
          nextTranscript.length >= previousLength + Math.max(100, Math.floor(previousLength * 0.01)) ||
          (data.savedChunks ?? 0) > previousSavedChunks ||
          (data.completedSubwindows ?? 0) > previousCompletedSubwindows;
        previousLength = nextTranscript.length;
        previousSavedChunks = data.savedChunks ?? previousSavedChunks;
        previousCompletedSubwindows = data.completedSubwindows ?? previousCompletedSubwindows;
        if (!madeProgress || pass >= passLimit) {
          if (pass >= passLimit) {
            partialMessage = `${partialMessage} Automatic processing stopped after ${passLimit} passes to limit OpenRouter cost. You can resume manually if more speech is missing.`.trim();
          }
          stillPartial = true;
          break;
        }
        pass += 1;
        setCurrentPass(pass);
        setMessage(t(`ការថតវែង — កំពុងបន្តផ្នែកទី ${pass}។ បាន ${nextTranscript.length.toLocaleString()} តួអក្សរ។`, `Long recording — continuing part ${pass}. ${nextTranscript.length.toLocaleString()} characters so far.`));
      }
      setMessage(
        stillPartial
          ? partialMessage || t("ផ្នែកខ្លះនៃការថតនេះមិនទាន់បានបំលែងជាអក្សរ។ សំឡេងទាំងមូលត្រូវបានរក្សាទុក។ សូមចុចបំលែងសំឡេងម្ដងទៀតដើម្បីបន្ត។", "Some of this recording is still not transcribed. The audio is saved in full. Click Re-transcribe audio again to continue.")
          : completeMessage
            ? completeMessage
          : hasTranscript
            ? t("បានជំនួសអត្ថបទប្រជុំ។ កំពុងផ្ទុកទិន្នន័យឡើងវិញ...", "Transcript replaced below. Refreshing meeting data...")
            : t("បានរក្សាទុកអត្ថបទប្រជុំ។ កំពុងផ្ទុកទិន្នន័យឡើងវិញ...", "Transcription saved below. Refreshing meeting data...")
      );
      window.setTimeout(() => router.refresh(), 50);
    } catch (error) {
      setMessage("");
      const detail = error instanceof Error ? error.message : t("មិនអាចបំលែងសំឡេងជាអក្សរបានទេ។", "Could not transcribe audio.");
      setError(
        detail.includes("more time") || detail.toLowerCase().includes("timed out")
          ? `${detail} ${t("អត្ថបទដែលចាប់បានមុននេះត្រូវបានរក្សាទុក ប្រសិនបើមាន។ សូមចុចម្ដងទៀតដើម្បីបន្ត។", "Previously transcribed text was saved, if any. Click again to continue.")}`
          : detail
      );
    } finally {
      window.clearInterval(progressTimer);
      setPending(false);
    }
  }, [durationSeconds, hasTranscript, languageMode, meetingId, onTranscribed, processingMode, router, t]);

  const translateSavedTranscript = useCallback(async () => {
    setTranslating(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch(`/api/meetings/${meetingId}/transcribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ languageMode, translateOnly: true })
      });
      const result = await readJsonResponse<{ transcript?: string; error?: string }>(response);
      if (!response.ok || !result.transcript) {
        throw new Error(result.error ?? t("មិនអាចបកប្រែអត្ថបទបានទេ។", "Could not translate the transcript."));
      }
      onTranscribed?.(result.transcript);
      setMessage(t("បានបកប្រែអត្ថបទដែលបានរក្សាទុករួច។", "Saved transcript translated."));
      router.refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : t("មិនអាចបកប្រែអត្ថបទបានទេ។", "Could not translate the transcript."));
    } finally {
      setTranslating(false);
    }
  }, [languageMode, meetingId, onTranscribed, router, t]);

  const matchRememberedVoices = useCallback(async () => {
    setRecognizing(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch(`/api/meetings/${meetingId}/recognize-speakers`, { method: "POST" });
      const result = await readJsonResponse<{ transcript?: string; matched?: number; message?: string; error?: string }>(response);
      if (!response.ok) throw new Error(result.error ?? t("មិនអាចស្គាល់អ្នកនិយាយបានទេ។", "Could not recognize speakers."));
      if (result.matched && result.transcript) {
        onTranscribed?.(result.transcript);
        setMessage(t(`បានផ្គូផ្គងអ្នកនិយាយ ${result.matched} នាក់ជាមួយសំឡេងដែលបានចងចាំ។`, `Matched ${result.matched} remembered speaker${result.matched === 1 ? "" : "s"}.`));
        router.refresh();
      } else {
        setMessage(result.message ?? t("មិនមានសំឡេងដែលបានចងចាំផ្គូផ្គងច្បាស់ទេ។ ឈ្មោះអ្នកនិយាយនៅដដែល។", "No remembered voice matched confidently; speaker labels were kept."));
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : t("មិនអាចស្គាល់អ្នកនិយាយបានទេ។", "Could not recognize speakers."));
    } finally {
      setRecognizing(false);
    }
  }, [meetingId, onTranscribed, router, t]);

  useEffect(() => {
    if (!autoStart || autoStartedRef.current || pending || hasTranscript) return;
    autoStartedRef.current = true;
    void transcribe();
  }, [autoStart, hasTranscript, pending, transcribe]);

  // Re-transcribing replaces the saved transcript outright (unlike
  // continuing an unfinished pass, which only fills in missing parts) -
  // confirm first so a stray click can't silently throw away a transcript
  // that was already reviewed or edited.
  const willReplaceTranscript = hasTranscript && (!hasUnfinishedTranscription || processingMode === "fresh");
  // Re-transcribing audio that already has a transcript charges quota again
  // (see app/api/meetings/[id]/transcribe/route.ts) - unless this exact
  // recording was already re-transcribed before, in which case it is a
  // free idempotent retry. Showing the worst case here is honest either
  // way: it either costs this many minutes, or nothing at all.
  const retranscribeMinutes = durationSeconds !== null ? Math.ceil(durationSeconds / 60) : null;
  function onTranscribeClick() {
    if (willReplaceTranscript && !window.confirm(
      t(
        `AI នឹងស្តាប់សំឡេងម្ដងទៀត ហើយជំនួសអត្ថបទបច្ចុប្បន្នទាំងស្រុង។ សកម្មភាពនេះមិនអាចត្រឡប់វិញបានទេ។${retranscribeMinutes !== null ? ` នឹងកាត់ប្រហែល ${retranscribeMinutes} នាទីពីកូតារបស់អ្នក (លើកលែងតែធ្លាប់បំលែងសំឡេងនេះរួចហើយ នោះឥតគិតថ្លៃ)។` : ""} បន្តទេ?`,
        `AI will listen to the audio again and replace the current transcript entirely. This cannot be undone.${retranscribeMinutes !== null ? ` This will deduct about ${retranscribeMinutes} minutes from your quota (free if this exact recording was already re-transcribed before).` : ""} Continue?`
      )
    )) return;
    void transcribe();
  }

  return (
    <div className="space-y-3 rounded-2xl border border-leaf/10 bg-gradient-to-br from-white to-emerald-50/50 p-4 shadow-sm">
      <div>
        <p className="font-semibold text-ink">
          {hasTranscript && hasUnfinishedTranscription
            ? t("បន្តការបំលែងសំឡេង", "Continue transcription")
            : hasTranscript ? t("បំលែងសំឡេងជាអក្សរឡើងវិញ", "Re-transcribe audio") : t("បំលែងសំឡេងជាអក្សរ", "Transcribe audio")}
        </p>
        <p className="mt-1 text-sm leading-6 text-slate-600">
          {hasTranscript
            ? hasUnfinishedTranscription
              ? t("បន្តពីផ្នែកសំឡេងដែលមិនទាន់ពេញ។ បើពាក្យខុសនៅផ្នែកដែលបានបញ្ចប់ សូមជ្រើសស្តាប់ពីដើមឡើងវិញ។", "Continue unfinished audio parts. To recheck words in parts already marked complete, select a full recheck below.")
              : t("AI នឹងស្តាប់ឯកសារសំឡេងដែលបានរក្សាទុកម្ដងទៀត ហើយជំនួសអត្ថបទបច្ចុប្បន្ន។ ប្រើនៅពេលអត្ថបទមានពាក្យខុសពីអ្វីដែលបាននិយាយ។", "AI will listen to the saved audio again and replace the current transcript. Use this when the transcript contains incorrect words.")
            : t("ជ្រើសភាសាដែលបាននិយាយ រួច AI នឹងបំលែងឯកសារសំឡេងទៅជាអត្ថបទប្រជុំ។", "Choose the spoken language, then AI will transcribe the saved audio.")}
        </p>
        <p className="mt-1 text-xs leading-5 text-slate-500">
          {t("ជ្រើសរបៀបអត្ថបទ៖ ខ្មែរ និងអង់គ្លេសរក្សាភាសាដែលបាននិយាយ។ ជម្រើសភាសាតែមួយនឹងបកប្រែអត្ថបទទាំងអស់ទៅភាសានោះ។", "Choose transcript mode: Khmer and English keeps the spoken languages. A single-language option translates all speech to that language.")}
        </p>
        {speakerNames.length ? (
          <p className="mt-1 text-xs leading-5 text-leaf">
            {t("ឈ្មោះអ្នកនិយាយ", "Speaker labels")}: {speakerNames.join(", ")}
          </p>
        ) : null}
      </div>

      {hasTranscript && hasUnfinishedTranscription ? (
        <div>
          <label className="mb-1 block text-sm font-semibold text-ink" htmlFor={`transcription-mode-${meetingId}`}>
            {t("របៀបស្តាប់សំឡេង", "Audio review mode")}
          </label>
          <select
            id={`transcription-mode-${meetingId}`}
            className="kh-input w-full"
            value={processingMode}
            onChange={(event) => setProcessingMode(event.target.value as "resume" | "fresh")}
            disabled={pending || translating}
          >
            <option value="resume">{t("បន្តតែផ្នែកខ្វះ (សន្សំថ្លៃ)", "Continue unfinished parts (lower cost)")}</option>
            <option value="fresh">{t("ស្តាប់ពីដើមឡើងវិញ (ការហៅ AI ច្រើន)", "Recheck the full recording (many AI requests)")}</option>
          </select>
          {processingMode === "fresh" ? (
            <p className="mt-1 text-xs leading-5 text-amber-800">
              {t("ការស្តាប់ពីដើមនឹងចំណាយ OpenRouter credits ច្រើនជាង ហើយលទ្ធផលថ្មីអាចជំនួសអត្ថបទចាស់មុនពេលគ្រប់ផ្នែកបញ្ចប់។ សូមទាញយកអត្ថបទចាស់បើចង់រក្សាទុក។", "A full recheck uses more OpenRouter credits. Partial new results may replace the saved transcript before every part finishes. Download the current transcript first if you need to keep it.")}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <select
          className="kh-input w-full sm:max-w-xs"
          value={languageMode}
          onChange={(event) => setLanguageMode(event.target.value as LanguageMode)}
          disabled={pending || translating}
        >
          <option value="km-en">{t("តាមពាក្យដែលបាននិយាយ (ខ្មែរ និងអង់គ្លេស)", "As spoken (Khmer and English)")}</option>
          <option value="km">{t("ខ្មែរ (បកប្រែទាំងអស់ជាខ្មែរ)", "Khmer (translate all speech to Khmer)")}</option>
          <option value="en">{t("អង់គ្លេស (បកប្រែទាំងអស់ជាអង់គ្លេស)", "English (translate all speech to English)")}</option>
        </select>
        <button className="kh-button-primary sm:w-auto" disabled={pending || recognizing || translating} onClick={onTranscribeClick} type="button">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
          {pending ? t("កំពុងបំលែងសំឡេង...", "Transcribing audio...")
            : hasTranscript && hasUnfinishedTranscription && processingMode === "resume"
              ? t("បន្តផ្នែកខ្វះ", "Continue unfinished parts")
              : hasTranscript && processingMode === "fresh"
                ? t("ស្តាប់ពីដើមឡើងវិញ", "Recheck full recording")
                : hasTranscript ? t("បំលែងសំឡេងឡើងវិញ", "Re-transcribe audio") : t("បំលែងសំឡេងជាអក្សរ", "Transcribe audio")}
        </button>
        {hasTranscript && languageMode !== "km-en" ? (
          <button className="kh-button-secondary sm:w-auto" disabled={pending || recognizing || translating} onClick={translateSavedTranscript} type="button">
            {translating ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {translating
              ? t("កំពុងបកប្រែអត្ថបទ...", "Translating transcript...")
              : t("បកប្រែអត្ថបទដែលបានរក្សាទុក", "Translate saved transcript")}
          </button>
        ) : null}
        {/^\s*(?:Speaker\s+\d+|Woman|Man|Female|Male)\s*:/im.test(currentTranscript) ? (
          <button className="kh-button-secondary sm:w-auto" disabled={pending || recognizing || translating} onClick={matchRememberedVoices} type="button">
            {recognizing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {recognizing ? t("កំពុងផ្គូផ្គងសំឡេង...", "Matching voices...") : t("ផ្គូផ្គងសំឡេងដែលបានចងចាំ", "Match remembered voices")}
          </button>
        ) : null}
      </div>

      {pending ? (
        <div className="rounded-2xl border border-leaf/20 bg-white p-3 shadow-sm">
          <div className="mb-2 flex items-center justify-between gap-3 text-xs font-semibold text-slate-500">
            <span>{t("កំពុងបម្លែងសំឡេង · ជុំទី", "Transcribing audio · pass")} {currentPass}</span>
            <span>{Math.floor(elapsedSeconds / 60)}:{String(elapsedSeconds % 60).padStart(2, "0")}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full w-1/3 animate-pulse rounded-full bg-leaf" />
          </div>
          <p className="mt-2 text-xs leading-5 text-slate-500">
            {t("សំឡេងវែងអាចចំណាយពេលច្រើន។ សូមកុំបិទទំព័រនេះរហូតដល់អត្ថបទត្រូវបានរក្សាទុក។", "Long recordings may take time. Keep this page open until the transcript is saved.")}
          </p>
        </div>
      ) : null}

      {message ? (
        <p className="flex items-start gap-2 rounded-lg bg-leaf/10 p-3 text-sm leading-6 text-leaf">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{message}</span>
        </p>
      ) : null}
      {error ? (
        <p className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm leading-6 text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}

