"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Languages } from "lucide-react";
import Link from "next/link";
import { AnalyzeInWorkspaceButton } from "@/components/analyze-in-workspace-button";
import { useBilingualText } from "@/lib/display-language";
import { readJsonResponse } from "@/lib/read-json-response";

type LanguageMode = "km" | "en";

export function TranscriptCardBody({ meetingId, initialTranscript }: { meetingId: string; initialTranscript: string }) {
  const t = useBilingualText();
  const [transcript, setTranscript] = useState(initialTranscript);
  const [languageMode, setLanguageMode] = useState<LanguageMode>("km");
  const [translating, setTranslating] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [focused, setFocused] = useState(false);
  const [error, setError] = useState("");
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (focused) bodyRef.current?.closest("article")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [focused]);

  async function translate() {
    setFocused(true);
    setExpanded(true);
    setTranslating(true);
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
      setTranscript(result.transcript);
      setExpanded(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("មិនអាចបកប្រែអត្ថបទបានទេ។", "Could not translate the transcript."));
    } finally {
      setTranslating(false);
    }
  }

  return (
    <div ref={bodyRef} className={`space-y-3${focused ? " translation-focus" : ""}`}>
      {focused ? (
        <button type="button" className="kh-button-secondary" onClick={() => setFocused(false)}>
          {t("មើលអត្ថបទប្រជុំទាំងអស់", "View all transcripts")}
        </button>
      ) : null}
      <p className={`whitespace-pre-wrap text-slate-700${focused ? " text-base leading-8" : " text-sm leading-7"}${expanded ? "" : " line-clamp-6"}`}>{transcript}</p>
      <div className="flex flex-wrap items-center gap-2">
        <select
          className="kh-input w-auto py-1.5 text-sm"
          value={languageMode}
          onChange={(event) => setLanguageMode(event.target.value as LanguageMode)}
          disabled={translating}
          aria-label={t("ភាសាសម្រាប់បកប្រែ", "Translate to")}
        >
          <option value="km">{t("ខ្មែរ", "Khmer")}</option>
          <option value="en">{t("អង់គ្លេស", "English")}</option>
        </select>
        <button type="button" className="kh-button-secondary" disabled={translating} onClick={() => void translate()}>
          {translating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Languages className="h-4 w-4" />}
          {translating ? t("កំពុងបកប្រែ...", "Translating...") : t("បកប្រែ", "Translate")}
        </button>
        <AnalyzeInWorkspaceButton transcript={transcript} />
        <Link className="kh-button-secondary" href={`/transcripts/${meetingId}`}>
          {t("បើកព័ត៌មានលម្អិតការប្រជុំ", "Open meeting details")}
        </Link>
      </div>
      {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
    </div>
  );
}
