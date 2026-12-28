import assert from "node:assert/strict";
import test from "node:test";
import { createInviteToken, verifiedInviteIssuer, verifyInviteToken, verifyMeetingInviteToken } from "./livekit-invite";

test("a guest invite only authorizes its own meeting room", () => {
  const inviteForA = createInviteToken("ROOM_A");
  assert.equal(verifyMeetingInviteToken({ liveRoom: "ROOM_A" }, "ROOM_A", inviteForA), true);
  assert.equal(verifyMeetingInviteToken({ liveRoom: "ROOM_B" }, "ROOM_A", inviteForA), false);
  assert.equal(verifyMeetingInviteToken({ liveRoom: "ROOM_A" }, "ROOM_B", inviteForA), false);
  assert.equal(verifyMeetingInviteToken(null, "ROOM_A", inviteForA), false);
});

test("a waiting-room invite stays valid for a week and binds its host", () => {
  const invite = createInviteToken("ROOM_A", "host-id");
  const [, expiresAt] = invite.split(".");
  assert.ok(Number(expiresAt) > Date.now() + 7 * 24 * 60 * 60 * 1000);
  assert.equal(verifyInviteToken("ROOM_A", invite), true);
  assert.equal(verifiedInviteIssuer("ROOM_A", invite), "host-id");
  assert.equal(verifyInviteToken("ROOM_A", invite.replace("host-id", "other-id")), false);
  assert.equal(verifyInviteToken("ROOM_B", invite), false);
});

test("existing three-part invite links remain valid", () => {
  const invite = createInviteToken("ROOM_A");
  assert.equal(verifyInviteToken("ROOM_A", invite), true);
  assert.equal(verifiedInviteIssuer("ROOM_A", invite), null);
});
