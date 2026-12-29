import assert from "node:assert/strict";
import test from "node:test";
import { AccessToken } from "livekit-server-sdk";
import { createInviteToken } from "@/lib/livekit-invite";
import { verifyGuestTrackIdentity } from "@/lib/livekit-track-authorization";

test("an invited guest can submit only their own signed track", async () => {
  const priorKey = process.env.LIVEKIT_API_KEY;
  const priorSecret = process.env.LIVEKIT_API_SECRET;
  process.env.LIVEKIT_API_KEY = "test-key";
  process.env.LIVEKIT_API_SECRET = "test-secret";
  try {
    const room = "TEST_ROOM";
    const invite = createInviteToken(room, "owner");
    const token = new AccessToken("test-key", "test-secret", {
      identity: "guest-1", name: "Dara", ttl: "1h"
    });
    token.addGrant({ room, roomJoin: true });
    const jwt = await token.toJwt();
    const smartNote = { liveRoom: room };

    assert.deepEqual(await verifyGuestTrackIdentity(smartNote, room, invite, jwt, "guest-1"), { name: "Dara" });
    assert.equal(await verifyGuestTrackIdentity(smartNote, room, invite, jwt, "guest-2"), null);
    assert.equal(await verifyGuestTrackIdentity(smartNote, "OTHER_ROOM", invite, jwt, "guest-1"), null);
    assert.equal(await verifyGuestTrackIdentity(smartNote, room, invite, "invalid", "guest-1"), null);
  } finally {
    if (priorKey === undefined) delete process.env.LIVEKIT_API_KEY;
    else process.env.LIVEKIT_API_KEY = priorKey;
    if (priorSecret === undefined) delete process.env.LIVEKIT_API_SECRET;
    else process.env.LIVEKIT_API_SECRET = priorSecret;
  }
});
