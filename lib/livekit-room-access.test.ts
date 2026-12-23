import assert from "node:assert/strict";
import test from "node:test";
import { createInviteToken } from "./livekit-invite";
import { liveKitRoomAccess } from "./livekit-room-access";

test("only the room owner may join without an invite", async () => {
  const store = {
    find: async () => ({ ownerId: "owner" }),
    claim: async () => { throw new Error("unexpected claim"); }
  };
  assert.equal(await liveKitRoomAccess("ROOM", "owner", null, store), "owner");
  assert.equal(await liveKitRoomAccess("ROOM", "other", null, store), null);
  assert.equal(await liveKitRoomAccess("ROOM", null, null, store), null);
});

test("a valid invite allows a guest but does not make them the owner", async () => {
  const store = {
    find: async () => ({ ownerId: "owner" }),
    claim: async () => { throw new Error("unexpected claim"); }
  };
  assert.equal(await liveKitRoomAccess("ROOM", "other", createInviteToken("ROOM"), store), "invitee");
  assert.equal(await liveKitRoomAccess("ROOM", null, createInviteToken("ROOM"), store), "invitee");
  assert.equal(await liveKitRoomAccess("OTHER", null, createInviteToken("ROOM"), store), null);
});

test("the first signed-in user claims an empty room", async () => {
  let ownerId: string | null = null;
  const store = {
    find: async () => ownerId ? { ownerId } : null,
    claim: async (_room: string, userId: string) => { ownerId = userId; }
  };
  assert.equal(await liveKitRoomAccess("ROOM", "owner", null, store), "owner");
  assert.equal(await liveKitRoomAccess("ROOM", "other", null, store), null);
});
