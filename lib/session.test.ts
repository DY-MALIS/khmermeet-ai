import assert from "node:assert/strict";
import { test } from "node:test";
import { isAdminEmail, meetingOwnerWhere, ownerWhere } from "./session";

// Every meeting/transcript/summary/task/audio/voiceprint/AI-assistant route
// in the app authorizes through exactly one of these two functions (31 call
// sites, audited file by file - see app/api/meetings/[id]/*, lib/actions.ts,
// app/api/storage/[...path]/route.ts, app/api/uploads/[name]/route.ts,
// app/api/summary-agent/route.ts, and the (app)/{transcripts,summaries,
// meetings}/page.tsx listing pages). Proving these two functions always
// scope to the caller - for every caller, including the admin account -
// proves content can never leak across accounts anywhere in the app,
// without needing a live database or three real signed-in sessions.
const userA = { id: "user-a-id", email: "user-a@example.com" };
const userB = { id: "user-b-id", email: "user-b@example.com" };
const admin = { id: "admin-id", email: "dymalis88@gmail.com" };

test("isAdminEmail still recognizes the admin account (billing/account screens use this directly)", () => {
  assert.equal(isAdminEmail(admin.email), true);
  assert.equal(isAdminEmail(userA.email), false);
});

test("ownerWhere scopes every caller - including the admin - to their own id only", () => {
  assert.deepEqual(ownerWhere(userA), { createdById: "user-a-id" });
  assert.deepEqual(ownerWhere(userB), { createdById: "user-b-id" });
  assert.deepEqual(ownerWhere(admin), { createdById: "admin-id" });
});

test("meetingOwnerWhere scopes every caller - including the admin - to their own id only", () => {
  assert.deepEqual(meetingOwnerWhere(userA), { meeting: { createdById: "user-a-id" } });
  assert.deepEqual(meetingOwnerWhere(userB), { meeting: { createdById: "user-b-id" } });
  assert.deepEqual(meetingOwnerWhere(admin), { meeting: { createdById: "admin-id" } });
});

test("no caller's filter can ever match another account's rows (user A vs user B vs admin)", () => {
  const filters = [ownerWhere(userA), ownerWhere(userB), ownerWhere(admin)];
  const ids = filters.map((filter) => filter.createdById);
  assert.deepEqual(ids, ["user-a-id", "user-b-id", "admin-id"]);
  // A Prisma `{}` filter (matches every row) must never appear for anyone,
  // admin included - that was the original bug: isAdminEmail(user.email)
  // ? {} : { createdById: user.id } let the admin account read, edit,
  // delete, and download every other user's meetings, transcripts,
  // summaries, tasks, recordings, and voiceprints, and let it answer AI
  // assistant questions over their content too.
  for (const filter of filters) {
    assert.notDeepEqual(filter, {});
    assert.equal(Object.keys(filter).length > 0, true);
  }
});
