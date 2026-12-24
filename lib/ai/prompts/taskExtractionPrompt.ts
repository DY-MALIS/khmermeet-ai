import { buildLanguageInstruction, type DocumentLanguageMode } from "@/lib/ai/prompts/languageInstruction";

// Without a reference date, a model has no way to resolve a relative phrase
// like "by next Monday" or "end of this month" - it can only guess, and a
// wrong guess (e.g. a stale year) lands in the database as a real deadline.
// `meetingDate` anchors every relative date to the meeting's own calendar
// day in Cambodia, the same timezone the rest of the app displays and
// compares deadlines in (see lib/meeting-analytics.ts).
function formatMeetingDateForPrompt(meetingDate: Date) {
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Phnom_Penh", weekday: "long" }).format(meetingDate);
  const isoDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Phnom_Penh" }).format(meetingDate);
  return `${isoDate} (${weekday})`;
}

export function buildTaskExtractionPrompt(transcript: string, language: DocumentLanguageMode, meetingDate: Date) {
  return `Extract action tasks from the transcript. Return valid JSON only, no markdown.

This meeting took place on ${formatMeetingDateForPrompt(meetingDate)}, Asia/Phnom_Penh time. Resolve every relative date phrase (tomorrow, next Monday, end of this month, in two weeks, etc.) relative to that date, not to any other date you might otherwise assume. A deadline can never be before the meeting date - if the only date you can infer would fall before it, or no date is mentioned at all, use null instead of guessing.

Language rule for every text value in the JSON (title, description, assigneeName, sourceText): ${buildLanguageInstruction(language)}

JSON shape:
{
  "tasks": [
    {
      "title": "short task title",
      "description": "clear description",
      "assigneeName": "person name or null",
      "deadline": "YYYY-MM-DD or null",
      "priority": "low | medium | high",
      "status": "not_started",
      "sourceText": "source sentence from transcript"
    }
  ]
}

If no tasks are found, return {"tasks":[]}.

Transcript:
${transcript}`;
}
