import { TokenVerifier } from "livekit-server-sdk";
import { cleanRoomName, verifyMeetingInviteToken } from "@/lib/livekit-invite";

export async function verifyGuestTrackIdentity(
  smartNote: unknown,
  room: unknown,
  inviteToken: unknown,
  livekitToken: unknown,
  speakerIdentity: string
) {
  const apiKey = process.env.LIVEKIT_API_KEY?.trim();
  const apiSecret = process.env.LIVEKIT_API_SECRET?.trim();
  if (!apiKey || !apiSecret || typeof livekitToken !== "string" || !livekitToken ||
      !verifyMeetingInviteToken(smartNote, room, inviteToken)) return null;

  const claims = await new TokenVerifier(apiKey, apiSecret).verify(livekitToken).catch(() => null);
  if (claims?.sub !== speakerIdentity || claims.video?.room !== cleanRoomName(room) || !claims.video?.roomJoin) {
    return null;
  }
  return { name: typeof claims.name === "string" ? claims.name.trim().slice(0, 80) : "" };
}
