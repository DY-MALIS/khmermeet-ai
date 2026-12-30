import { NextResponse } from "next/server";
import { AccessToken } from "livekit-server-sdk";
import { getOptionalUser } from "@/lib/session";
import { cleanRoomName, createInviteToken, verifyInviteToken, verifiedInviteIssuer } from "@/lib/livekit-invite";
import { MAX_MEETING_DURATION_SECONDS } from "@/lib/meeting-duration";
import { chargeAudioUsage, requireAudioAllowance, UsageLimitError, VideoAddonRequiredError } from "@/lib/usage-quota";
import { countLiveKitParticipants, hasLiveKitHost } from "@/lib/livekit-egress";
import { VIDEO_ADDON_MAX_PARTICIPANTS } from "@/lib/billing-plans";
import { liveKitParticipantIdentity } from "@/lib/livekit-participant-identity";

export const dynamic = "force-dynamic";

function cleanDisplayName(value: unknown) {
  const name = typeof value === "string" ? value.trim() : "";
  return name.slice(0, 80) || "KhmerMeet User";
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const room = cleanRoomName(body.room);
    const name = cleanDisplayName(body.name);
    const user = await getOptionalUser();
    const livekitUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL?.trim() || process.env.LIVEKIT_URL?.trim();
    const apiKey = process.env.LIVEKIT_API_KEY?.trim();
    const apiSecret = process.env.LIVEKIT_API_SECRET?.trim();

    if (!room) {
      return NextResponse.json({ error: "Room code is required." }, { status: 400 });
    }

    const hasValidInvite = verifyInviteToken(room, body.inviteToken);
    const isInvitedGuest = hasValidInvite && (!user || verifiedInviteIssuer(room, body.inviteToken) !== user.id);
    if (!user && !hasValidInvite) {
      return NextResponse.json({ error: "Invite link is required to join this call as a guest." }, { status: 401 });
    }

    if (!livekitUrl || !apiKey || !apiSecret) {
      return NextResponse.json(
        {
          error: "Online meetings are not configured.",
          hint: "Set NEXT_PUBLIC_LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET in Vercel."
        },
        { status: 500 }
      );
    }

    // Keep the LiveKit identity stable when the same browser rejoins. A
    // disconnecting participant can remain in LiveKit's roster briefly.
    const identity = liveKitParticipantIdentity(
      isInvitedGuest ? "guest" : "host", name, room, body.joinNonce, apiSecret
    );

    // An invite authorizes another participant as a guest even when their
    // browser has a session. The issuer remains the host on reconnect.
    let usageSessionId: string | null = null;
    if (isInvitedGuest && !(await hasLiveKitHost(room))) {
      return NextResponse.json({ code: "HOST_NOT_READY", error: "Waiting for the host to start the meeting." }, { status: 409 });
    }
    if (user && !isInvitedGuest) {
      const quota = await requireAudioAllowance(user.id, "live");
      // The video add-on caps a room at 100 people; Unlimited accounts are
      // exempt from every cap, same as their other quota checks.
      if (quota.plan !== "unlimited") {
        const participantCount = await countLiveKitParticipants(room, identity);
        if (participantCount >= VIDEO_ADDON_MAX_PARTICIPANTS) {
          return NextResponse.json(
            { error: `This video meeting already has the video add-on's maximum of ${VIDEO_ADDON_MAX_PARTICIPANTS} participants.` },
            { status: 403 }
          );
        }
      }
      usageSessionId = crypto.randomUUID();
      await chargeAudioUsage(user.id, `live-session:${usageSessionId}`, 0, "live");
    }

    const token = new AccessToken(apiKey, apiSecret, {
      identity,
      name,
      // Must outlast the longest call this app supports (12h meeting cap):
      // LiveKit's automatic reconnect reuses this exact token, so a shorter
      // TTL meant one network drop past the 2h mark ended a long call for
      // that participant permanently, with no way back in. The token only
      // grants access to this one room, and anyone holding a valid invite
      // can mint a fresh one on demand anyway, so its lifetime was never
      // the thing actually gating access - the invite token is.
      ttl: MAX_MEETING_DURATION_SECONDS + 60 * 60
    });

    token.addGrant({
      room,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true
    });

    return NextResponse.json({
      token: await token.toJwt(),
      livekitUrl,
      room,
      identity,
      name,
      inviteToken: isInvitedGuest ? body.inviteToken : createInviteToken(room, user!.id),
      usageSessionId
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not create LiveKit token." },
      { status: error instanceof UsageLimitError || error instanceof VideoAddonRequiredError ? 402 : 500 }
    );
  }
}
