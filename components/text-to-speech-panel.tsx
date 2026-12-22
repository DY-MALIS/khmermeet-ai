"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Loader2, Square, Volume2 } from "lucide-react";
import { useBilingualText } from "@/lib/display-language";
import { readJsonResponse } from "@/lib/read-json-response";
import { encodeBuffersAsWav, playVoiceStream, unlockAnswerAudio, type VoicePlayback } from "@/lib/client/answer-voice";

const MAX_CHARS = 2000;
type VoiceGender = "female" | "male";

export function TextToSpeechPanel() {
  const t = useBilingualText();
  const [text, setText] = useState("");
  const [gender, setGender] = useState<VoiceGender>("female");
  const [status, setStatus] = useState<"idle" | "loading" | "speaking">("idle");
  const [error, setError] = useState("");
  const [download, setDownload] = useState<{ url: string; filename: string } | null>(null);
  const playbackRef = useRef<VoicePlayback | null>(null);
  const requestRef = useRef(0);
  const downloadUrlRef = useRef<string | null>(null);

  function clearDownload() {
    if (downloadUrlRef.current) URL.revokeObjectURL(downloadUrlRef.current);
    downloadUrlRef.current = null;
    setDownload(null);
  }

  useEffect(() => () => clearDownload(), []);

  // Whatever synthesized up to this point is still worth keeping, whether
  // playback ran to the end or was cut short - stopping early must not throw
  // away audio that already exists just because the listener heard enough.
  function finalizeDownload(playback: VoicePlayback | null) {
    if (!playback?.buffers.length) return;
    const wav = encodeBuffersAsWav(playback.buffers);
    if (!wav) return;
    if (downloadUrlRef.current) URL.revokeObjectURL(downloadUrlRef.current);
    const url = URL.createObjectURL(wav);
    downloadUrlRef.current = url;
    setDownload({ url, filename: `khmermeet-speech-${Date.now()}.wav` });
  }

  function stop() {
    requestRef.current += 1;
    finalizeDownload(playbackRef.current);
    playbackRef.current?.stop();
    playbackRef.current = null;
    setStatus("idle");
  }

  // unlockAnswerAudio() must run synchronously inside this click handler -
  // iPhone refuses to start Web Audio once an await has already happened.
  async function play() {
    const clean = text.trim();
    if (!clean) return;
    stop();
    clearDownload();
    unlockAnswerAudio();
    const request = ++requestRef.current;
    const isCurrent = () => request === requestRef.current;
    setError("");
    setStatus("loading");
    try {
      const response = await fetch("/api/text-to-speech", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: clean, voice: gender })
      });
      if (!response.ok) throw new Error((await readJsonResponse<{ error?: string }>(response)).error ?? t("មិនអាចអានបានទេ។", "Could not read this aloud."));
      if (!isCurrent()) return;
      const playback = playVoiceStream(response);
      playbackRef.current = playback;
      setStatus("speaking");
      const outcome = await playback.done;
      if (!isCurrent()) return;
      if (outcome === "failed") throw new Error(t("មិនអាចអានបានទេ។", "Could not read this aloud."));
      finalizeDownload(playback);
      setStatus("idle");
    } catch (cause) {
      if (!isCurrent()) return;
      setStatus("idle");
      setError(cause instanceof Error ? cause.message : t("មិនអាចអានបានទេ។", "Could not read this aloud."));
    }
  }

  return (
    <section className="kh-card space-y-4 p-5 sm:p-6">
      <div>
        <p className="text-sm font-semibold text-leaf">{t("បម្លែងអត្ថបទជាសំឡេង", "Text to speech")}</p>
        <h2 className="text-xl font-bold text-ink">{t("វាយអត្ថបទ ហើយស្ដាប់វាអាន", "Type text and hear it read aloud")}</h2>
        <p className="mt-1 text-sm text-slate-500">
          {t("គាំទ្រភាសាខ្មែរ និងអង់គ្លេស។", "Supports Khmer and English.")}
        </p>
      </div>

      <div>
        <textarea
          className="kh-input min-h-40"
          value={text}
          onChange={(event) => setText(event.target.value.slice(0, MAX_CHARS))}
          placeholder={t("វាយ ឬបិទភ្ជាប់អត្ថបទនៅទីនេះ...", "Type or paste text here...")}
          maxLength={MAX_CHARS}
        />
        <p className="mt-1 text-right text-xs text-slate-400">{text.length}/{MAX_CHARS}</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <select
          className="kh-input w-auto"
          value={gender}
          onChange={(event) => setGender(event.target.value === "male" ? "male" : "female")}
          disabled={status !== "idle"}
        >
          <option value="female">{t("សំឡេងស្រី", "Female voice")}</option>
          <option value="male">{t("សំឡេងប្រុស", "Male voice")}</option>
        </select>

        {status === "speaking" ? (
          <button type="button" className="kh-button-secondary" onClick={stop}>
            <Square className="h-4 w-4" />
            {t("បញ្ឈប់", "Stop")}
          </button>
        ) : (
          <button type="button" className="kh-button-primary" onClick={() => void play()} disabled={!text.trim() || status === "loading"}>
            {status === "loading" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Volume2 className="h-4 w-4" />}
            {status === "loading" ? t("កំពុងរៀបចំសំឡេង...", "Preparing audio...") : t("អានឮៗ", "Read aloud")}
          </button>
        )}

        {download ? (
          <a className="kh-button-secondary" href={download.url} download={download.filename}>
            <Download className="h-4 w-4" />
            {t("ទាញយកឯកសារសំឡេង", "Download audio")}
          </a>
        ) : null}
      </div>

      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
    </section>
  );
}
