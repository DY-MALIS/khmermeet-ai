import { NextResponse } from "next/server";
import { publicAiTranscriptionError } from "@/lib/api-error-messages";
import { normalizeTranscriptionLanguageMode, transcribeAudio } from "@/lib/storage";
import { requireUser } from "@/lib/session";
import { rateLimitResponse } from "@/lib/rate-limit";
import { requireAudioAllowance, UsageLimitError, VideoAddonRequiredError } from "@/lib/usage-quota";

export const maxDuration = 60;

export async function POST(request: Request) {
  const user = await requireUser();
  const limited = await rateLimitResponse(user.id, "ai-transcribe");
  if (limited) return limited;
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Could not read the uploaded audio chunk." }, { status: 400 });
  }
  const file = formData.get("audio");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Missing audio chunk." }, { status: 400 });
  }
  try {
    await requireAudioAllowance(user.id, "live");
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not check audio allowance." },
      { status: error instanceof UsageLimitError || error instanceof VideoAddonRequiredError ? 402 : 400 }
    );
  }

  const speakersField = formData.get("speakers");
  const speakerNames = typeof speakersField === "string" ? parseSpeakerNames(speakersField) : [];
  const languageMode = normalizeTranscriptionLanguageMode(formData.get("languageMode"));

  try {
    const transcript = await transcribeAudio(file, speakerNames, languageMode, {
      mode: "live",
      timeoutMs: 45000
    });
    return NextResponse.json({ transcript });
  } catch (error) {
    const publicError = publicAiTranscriptionError(error);
    return NextResponse.json(
      { error: publicError.message },
      { status: publicError.status }
    );
  }
}

function parseSpeakerNames(value: string) {
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((speaker): speaker is string => typeof speaker === "string")
      .map((speaker) => speaker.trim())
      .filter(Boolean)
      .slice(0, 100);
  } catch {
    return [];
  }
}
