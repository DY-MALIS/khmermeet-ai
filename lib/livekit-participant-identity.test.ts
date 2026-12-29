import assert from "node:assert/strict";
import test from "node:test";
import { liveKitParticipantIdentity } from "./livekit-participant-identity";

test("the same participant can rejoin without occupying a second room slot", () => {
  const nonce = "30b6d41e-6a52-4615-952d-eac1aaf4ac35";
  const first = liveKitParticipantIdentity("guest", "Sokha", "ROOM1", nonce, "server-secret");
  assert.equal(first, liveKitParticipantIdentity("guest", "Sokha", "ROOM1", nonce, "server-secret"));
  assert.notEqual(first, liveKitParticipantIdentity("guest", "Sokha", "ROOM1", "af9db442-40f6-40ab-9302-3e59efa8ad74", "server-secret"));
  assert.notEqual(first, liveKitParticipantIdentity("guest", "Sokha", "ROOM2", nonce, "server-secret"));
});
