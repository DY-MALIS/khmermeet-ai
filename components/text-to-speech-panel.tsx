"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Loader2, Pause, Play, Square, Volume2 } from "lucide-react";
import { cn } from "@/components/ui";
import { useBilingualText } from "@/lib/display-language";
import { readJsonResponse } from "@/lib/read-json-response";
import { encodeBuffersAsWav, playVoiceStream, unlockAnswerAudio, type VoicePlayback } from "@/lib/client/answer-voice";

const MAX_CHARS = 2000;
const WAVEFORM_BARS = 48;
type VoiceGender = "female" | "male";
type SpeechClip = { url: string; filename: string; peaks: number[]; duration: number };

// Downsamples decoded sentence buffers into bar heights for a waveform
// preview - peak amplitude per bar, normalized against the loudest bar so
// quiet clips still render a readable shape instead of near-flat lines.
function computeWaveformPeaks(buffers: AudioBuffer[], barCount = WAVEFORM_BARS): number[] {
  const totalLength = buffers.reduce((sum, buffer) => sum + buffer.length, 0);
  if (!totalLength) return [];
  const samplesPerBar = Math.max(1, Math.floor(totalLength / barCount));
  const peaks: number[] = [];
  let bufferIndex = 0;
  let channelData = buffers[0]?.getChannelData(0);
  let sampleIndex = 0;
  for (let bar = 0; bar < barCount; bar += 1) {
    let max = 0;
    for (let s = 0; s < samplesPerBar; s += 1) {
      while (channelData && sampleIndex >= channelData.length) {
        bufferIndex += 1;
        channelData = buffers[bufferIndex]?.getChannelData(0);
        sampleIndex = 0;
      }
      if (!channelData) break;
      const value = Math.abs(channelData[sampleIndex]);
      if (value > max) max = value;
      sampleIndex += 1;
    }
    peaks.push(max);
  }
  const loudest = Math.max(...peaks, 0.01);
  return peaks.map((peak) => Math.max(0.08, peak / loudest));
}

function formatClipDuration(seconds: number) {
  const total = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${minutes}:${secs.toString().padStart(2, "0")}`;
}

export function TextToSpeechPanel() {
  const t = useBilingualText();
  const [text, setText] = useState("");
  const [gender, setGender] = useState<VoiceGender>("female");
  const [status, setStatus] = useState<"idle" | "loading" | "speaking">("idle");
  const [error, setError] = useState("");
  const [clip, setClip] = useState<SpeechClip | null>(null);
  const [isClipPlaying, setIsClipPlaying] = useState(false);
  const [clipProgress, setClipProgress] = useState(0);
  const playbackRef = useRef<VoicePlayback | null>(null);
  const requestRef = useRef(0);
  const clipUrlRef = useRef<string | null>(null);
  const clipAudioRef = useRef<HTMLAudioElement | null>(null);

  function clearClip() {
    clipAudioRef.current?.pause();
    setIsClipPlaying(false);
    setClipProgress(0);
    if (clipUrlRef.current) URL.revokeObjectURL(clipUrlRef.current);
    clipUrlRef.current = null;
    setClip(null);
  }

  useEffect(() => () => clearClip(), []);

  // Whatever synthesized up to this point is still worth keeping, whether
  // playback ran to the end or was cut short - stopping early must not throw
  // away audio that already exists just because the listener heard enough.
  function finalizeDownload(playback: VoicePlayback | null) {
    if (!playback?.buffers.length) return;
    const wav = encodeBuffersAsWav(playback.buffers);
    if (!wav) return;
    if (clipUrlRef.current) URL.revokeObjectURL(clipUrlRef.current);
    const url = URL.createObjectURL(wav);
    clipUrlRef.current = url;
    const duration = playback.buffers.reduce((sum, buffer) => sum + buffer.duration, 0);
    setClip({ url, filename: `khmermeet-speech-${Date.now()}.wav`, peaks: computeWaveformPeaks(playback.buffers), duration });
  }

  function toggleClipPlayback() {
    const audio = clipAudioRef.current;
    if (!audio) return;
    if (isClipPlaying) {
      audio.pause();
      setIsClipPlaying(false);
    } else {
      void audio.play();
      setIsClipPlaying(true);
    }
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
    clearClip();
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

      </div>

      {clip ? (
        <div className="flex items-center gap-3 rounded-2xl bg-[#0b1f1a] p-3 text-white">
          <audio
            ref={clipAudioRef}
            src={clip.url}
            className="hidden"
            onTimeUpdate={(event) => {
              const audio = event.currentTarget;
              if (audio.duration) setClipProgress(audio.currentTime / audio.duration);
            }}
            onEnded={() => {
              setIsClipPlaying(false);
              setClipProgress(0);
            }}
          />
          <button
            type="button"
            onClick={toggleClipPlayback}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 transition hover:bg-white/20"
            aria-label={isClipPlaying ? t("ផ្អាក", "Pause") : t("ចាក់", "Play")}
          >
            {isClipPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 translate-x-[1px]" />}
          </button>
          <div className="flex h-10 flex-1 items-end gap-[2px] overflow-hidden">
            {clip.peaks.map((peak, index) => (
              <span
                key={index}
                className={cn(
                  "w-full shrink-0 rounded-full transition-colors",
                  index / clip.peaks.length <= clipProgress ? "bg-emerald-400" : "bg-white/25"
                )}
                style={{ height: `${Math.max(10, peak * 100)}%` }}
              />
            ))}
          </div>
          <span className="shrink-0 text-xs text-white/60">{formatClipDuration(clip.duration)}</span>
          <a
            href={clip.url}
            download={clip.filename}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-white/80 transition hover:bg-white/10 hover:text-white"
            aria-label={t("ទាញយកឯកសារសំឡេង", "Download audio")}
          >
            <Download className="h-4 w-4" />
          </a>
        </div>
      ) : null}

      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
    </section>
  );
}
