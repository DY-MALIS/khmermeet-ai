import { NextResponse } from "next/server";
import { cleanRoomName, verifyInviteToken } from "@/lib/livekit-invite";
import { hasLiveKitHost } from "@/lib/livekit-egress";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const room = cleanRoomName(url.searchParams.get("room"));
  const inviteToken = url.searchParams.get("invite");
  if (!verifyInviteToken(room, inviteToken)) {
    return NextResponse.json({ error: "A valid invite link is required." }, { status: 401 });
  }

  const hostReady = await hasLiveKitHost(room);
  return NextResponse.json({ hostReady }, { headers: { "Cache-Control": "no-store" } });
}
