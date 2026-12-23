import { NextResponse } from "next/server";
import { requireUser } from "@/lib/session";
import { canManageLegacyEgress } from "@/lib/recording-access";
import { listStorageFolder } from "@/lib/storage";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    if (!canManageLegacyEgress(user)) return NextResponse.json({ error: "Recording not found." }, { status: 404 });
    const prefix = new URL(request.url).searchParams.get("prefix")?.trim() || "";
    if (!prefix.startsWith("vault/livekit-egress/") || prefix.includes("..")) {
      return NextResponse.json({ error: "Invalid segments prefix." }, { status: 400 });
    }

    const segments = await listStorageFolder(prefix);
    return NextResponse.json({ segments });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not list recording segments." },
      { status: 500 }
    );
  }
}
