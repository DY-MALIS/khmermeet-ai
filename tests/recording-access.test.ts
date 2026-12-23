import assert from "node:assert/strict";
import test from "node:test";
import { canManageLegacyEgress, isEgressSegmentForMeeting } from "../lib/recording-access";

test("a regular signed-in user cannot manage an unowned legacy Egress job", () => {
  assert.equal(canManageLegacyEgress({ isAdmin: false }), false);
  assert.equal(canManageLegacyEgress({ isAdmin: true }), true);
});

test("a meeting can transcribe only segments under its attached recording", () => {
  const audioUrl = "/api/storage/vault/livekit-egress/ROOM/2026-12-23-meeting.m4a";
  assert.equal(isEgressSegmentForMeeting(audioUrl, "vault/livekit-egress/ROOM/2026-12-23-meeting/segments/speaker/segment0001.ts"), true);
  assert.equal(isEgressSegmentForMeeting(audioUrl, "vault/livekit-egress/OTHER/2026-12-23-meeting/segments/speaker/segment0001.ts"), false);
  assert.equal(isEgressSegmentForMeeting(audioUrl, "vault/livekit-egress/ROOM/2026-12-23-meeting-2/segments/speaker/segment0001.ts"), false);
  assert.equal(isEgressSegmentForMeeting(null, "vault/livekit-egress/ROOM/2026-12-23-meeting/segments/speaker/segment0001.ts"), false);
  assert.equal(isEgressSegmentForMeeting(audioUrl, "vault/livekit-egress/ROOM/2026-12-23-meeting/segments/../secret.ts"), false);
});
