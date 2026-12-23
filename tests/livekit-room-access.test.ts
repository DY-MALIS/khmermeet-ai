import assert from "node:assert/strict";
import test from "node:test";
import { createInviteToken, roomForTokenRequest, verifyInviteToken } from "../lib/livekit-invite";

test("a signed-in user without an invite gets a fresh room, not the requested room", () => {
  const requested = "SOMEONE-ELSES-ROOM";
  const created = roomForTokenRequest(requested, false);
  assert.notEqual(created, requested);
  assert.match(created, /^KM-[A-F0-9]{20}$/);
  assert.notEqual(roomForTokenRequest(requested, false), created);
});

test("a valid invite lets the recipient join the exact room", () => {
  const room = "HOST-ROOM";
  const invite = createInviteToken(room);
  assert.equal(verifyInviteToken(room, invite), true);
  assert.equal(verifyInviteToken("OTHER-ROOM", invite), false);
  assert.equal(roomForTokenRequest(room, verifyInviteToken(room, invite)), room);
});
