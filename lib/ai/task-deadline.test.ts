import assert from "node:assert/strict";
import { test } from "node:test";
import { clampTaskDeadline } from "./openrouter";

const meetingDate = new Date("2026-12-23T10:00:00.000Z"); // a meeting in Phnom Penh on 2026-12-23

test("keeps a deadline on or after the meeting's own calendar day", () => {
  assert.equal(clampTaskDeadline("2026-12-23", meetingDate), "2026-12-23");
  assert.equal(clampTaskDeadline("2026-12-31", meetingDate), "2026-12-31");
});

test("drops a deadline before the meeting's calendar day instead of saving a stale date", () => {
  assert.equal(clampTaskDeadline("2025-01-15", meetingDate), null);
  assert.equal(clampTaskDeadline("2026-12-22", meetingDate), null);
});

test("passes through null/undefined/unparsable deadlines as null", () => {
  assert.equal(clampTaskDeadline(null, meetingDate), null);
  assert.equal(clampTaskDeadline(undefined, meetingDate), null);
  assert.equal(clampTaskDeadline("not a date", meetingDate), null);
});

test("compares by calendar day in Asia/Phnom_Penh, not the raw UTC instant", () => {
  // 2026-12-23T18:00:00Z is already 2026-12-24 01:00 in Phnom Penh (UTC+7),
  // so a meeting that late in UTC still anchors to its Phnom Penh day.
  const lateUtcMeeting = new Date("2026-12-23T18:00:00.000Z");
  assert.equal(clampTaskDeadline("2026-12-24", lateUtcMeeting), "2026-12-24");
  assert.equal(clampTaskDeadline("2026-12-23", lateUtcMeeting), null);
});
