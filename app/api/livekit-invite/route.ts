import { NextResponse } from "next/server";
import { requireUser } from "@/lib/session";
import { cleanRoomName, createInviteToken } from "@/lib/livekit-invite";
import { requireAudioAllowance, UsageLimitError, VideoAddonRequiredError } from "@/lib/usage-quota";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const body = await request.json().catch(() => ({}));
    const room = cleanRoomName(body.room);
    if (!room) return NextResponse.json({ error: "Room code is required." }, { status: 400 });

    await requireAudioAllowance(user.id, "live");
    return NextResponse.json({ room, inviteToken: createInviteToken(room, user.id) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not create invite link." },
      { status: error instanceof UsageLimitError || error instanceof VideoAddonRequiredError ? 402 : 500 }
    );
  }
}
