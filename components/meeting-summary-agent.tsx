"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bot, Download, FileText, Loader2, Send, Sparkles } from "lucide-react";
import { useUiText } from "@/components/localized-text";
import { SummaryTranslator } from "@/components/summary-translator";
import { readJsonResponse } from "@/lib/read-json-response";

// Leelawadee UI ships with Windows 10/11 and is one of the few fonts with
// proper Khmer glyph coverage - without setting this explicitly, Word falls
// back to its default (Calibri), which can't render Khmer script at all.
const KHMER_FONT = "Leelawadee UI";

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function MeetingSummaryAgent({ meetingId, hasTranscript }: { meetingId: string; hasTranscript: boolean }) {
  const router = useRouter();
  const text = useUiText();
  const [command, setCommand] = useState("");
  const [answer, setAnswer] = useState("");
  // Set when the model stopped before finishing - the answer below is real
  // but incomplete, and a summary that stops mid-sentence reads as finished
  // to anyone finding it later.
  const [partialNotice, setPartialNotice] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [exportingWord, setExportingWord] = useState(false);
  const safeFileName = (command.trim() || "summary-answer").replace(/[^\wក-៿-]+/g, "-");

  function exportAnswerText() {
    downloadBlob(new Blob([answer], { type: "text/plain;charset=utf-8" }), `${safeFileName}.txt`);
  }

  async function exportAnswerWord() {
    setExportingWord(true);
    try {
      const { Document, HeadingLevel, Packer, Paragraph, TextRun } = await import("docx");
      const bodySize = 26; // 13pt
      const paragraphs = answer.split("\n").map(
        (line) =>
          new Paragraph({
            children: [new TextRun({ text: line, size: bodySize, font: KHMER_FONT })],
            spacing: { after: 160 }
          })
      );
      const doc = new Document({
        sections: [
          {
            children: [
              new Paragraph({
                heading: HeadingLevel.HEADING_1,
                spacing: { after: 240 },
                children: [new TextRun({ text: command.trim() || text.summaryAgentTitle, size: 32, bold: true, font: KHMER_FONT, color: "18745F" })]
              }),
              ...paragraphs
            ]
          }
        ]
      });
      const blob = await Packer.toBlob(doc);
      downloadBlob(blob, `${safeFileName}.docx`);
    } finally {
      setExportingWord(false);
    }
  }

  async function runAgent(nextCommand = command) {
    const cleanCommand = nextCommand.trim();
    if (!cleanCommand || !hasTranscript) return;

    setLoading(true);
    setError("");
    setAnswer("");
    setPartialNotice("");
    try {
      const response = await fetch("/api/summary-agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meetingId, command: cleanCommand })
      });
      const data = await readJsonResponse<{
        answer?: string;
        updatedSummary?: boolean;
        error?: string;
        partial?: boolean;
      }>(response);
      if (!response.ok) throw new Error(data.error ?? text.summaryAgentFailed);
      setAnswer(data.answer ?? "");
      if (data.partial) {
        setPartialNotice(text.summaryAgentPartial);
      }
      if (data.updatedSummary) router.refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : text.summaryAgentFailed);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-4 rounded-xl border border-leaf/15 bg-leaf/5 p-4">
      <div className="mb-3 flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-leaf text-white">
          <Bot className="h-4 w-4" />
        </span>
        <div>
          <p className="flex items-center gap-2 text-sm font-bold text-leaf">
            {text.summaryAgentTitle}
            <Sparkles className="h-3.5 w-3.5" />
          </p>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            {text.summaryAgentDescription}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          className="kh-input"
          value={command}
          onChange={(event) => setCommand(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") void runAgent();
          }}
          placeholder={hasTranscript ? text.summaryAgentPlaceholder : text.summaryAgentNeedsTranscript}
          disabled={!hasTranscript || loading}
        />
        <button className="kh-button-primary shrink-0 sm:w-auto" type="button" onClick={() => void runAgent()} disabled={!hasTranscript || loading || !command.trim()}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          {text.command}
        </button>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {[text.quickShortSummary, text.quickLongSummary, text.quickDecisions, text.quickNextSteps].map((quickCommand) => (
          <button
            className="rounded-full border border-leaf/15 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-leaf/10 hover:text-leaf disabled:opacity-50"
            disabled={!hasTranscript || loading}
            key={quickCommand}
            type="button"
            onClick={() => {
              setCommand(quickCommand);
              void runAgent(quickCommand);
            }}
          >
            {quickCommand}
          </button>
        ))}
      </div>

      {error ? <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div> : null}
      {answer ? (
        <div className="mt-3 rounded-lg bg-white p-3">
          <p className="mb-2 text-xs font-bold uppercase text-leaf">{text.agentAnswer}</p>
          {partialNotice ? (
            <div className="mb-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs font-semibold text-amber-800">
              {partialNotice}
            </div>
          ) : null}
          <div className="whitespace-pre-wrap text-sm leading-7 text-slate-700">{answer}</div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="kh-button-secondary" onClick={exportAnswerText}>
              <Download className="h-4 w-4" /> {text.exportTextShort}
            </button>
            <button type="button" className="kh-button-secondary" onClick={() => void exportAnswerWord()} disabled={exportingWord}>
              <FileText className="h-4 w-4" /> {exportingWord ? text.exportingInProgress : text.exportWordShort}
            </button>
          </div>
          <SummaryTranslator summary={answer} />
        </div>
      ) : null}
    </div>
  );
}
