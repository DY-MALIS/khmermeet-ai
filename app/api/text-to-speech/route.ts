import { NextResponse } from "next/server";
import { requireUser } from "@/lib/session";
import { synthesizeGeminiSpeech, synthesizeSpeech } from "@/lib/ai/openrouter";
import { splitIntoSpokenPieces } from "@/lib/ai/spoken-pieces";
import { publicAiTranscriptionError } from "@/lib/api-error-messages";
import { rateLimitResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
// Next to the database (Seoul) - see meetings/[id]/speak.
export const preferredRegion = "icn1";

// General-purpose "type text, hear it spoken" tool. Same streaming synthesis
// pipeline as meetings/[id]/speak (see that route for the frame format and
// the Gemini-first/gpt-audio-fallback reasoning) - this one isn't scoped to
// a meeting, so a per-user rate limit is what keeps it from being used as a
// free unlimited TTS service.
export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const [limited, body] = await Promise.all([
      rateLimitResponse(user.id, "ai-generate"),
      request.json().catch(() => ({}))
    ]);
    if (limited) return limited;

    const text = typeof body?.text === "string" ? body.text.trim().slice(0, 2000) : "";
    if (!text) return NextResponse.json({ error: "Text is required." }, { status: 400 });
    const gender = body?.voice === "male" ? "male" : "female";

    const voiced = splitIntoSpokenPieces(text).map((piece) =>
      synthesizeGeminiSpeech(piece, gender, 25000).catch((error) => {
        console.warn("Gemini voice failed, using gpt-audio:", error instanceof Error ? error.message : error);
        return synthesizeSpeech(piece, 30000, gender);
      })
    );
    // An unobserved rejection would crash the function if the stream stops
    // early; each promise is still awaited in order below.
    voiced.forEach((promise) => promise.catch(() => undefined));

    const frameLength = (length: number) => {
      const header = new Uint8Array(4);
      new DataView(header.buffer).setUint32(0, length);
      return header;
    };
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        for (const promise of voiced) {
          try {
            const wav = await promise;
            controller.enqueue(frameLength(wav.length));
            controller.enqueue(new Uint8Array(wav));
          } catch (error) {
            console.warn("Voice piece failed:", error instanceof Error ? error.message : error);
            controller.enqueue(frameLength(0));
            break;
          }
        }
        controller.close();
      }
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Encoding": "identity",
        "Cache-Control": "no-store, no-transform",
        "X-Accel-Buffering": "no"
      }
    });
  } catch (error) {
    const publicError = publicAiTranscriptionError(error);
    return NextResponse.json({ error: publicError.message }, { status: publicError.status });
  }
}
