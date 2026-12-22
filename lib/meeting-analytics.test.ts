import assert from "node:assert/strict";
import test from "node:test";
import { startOfTodayInCambodia, sumSpeakingTimeBySpeaker } from "./meeting-analytics";

test("overdue cutoff changes at Cambodian midnight, not UTC midnight", () => {
  assert.equal(startOfTodayInCambodia(new Date("2026-12-21T16:59:59Z")).toISOString(), "2026-12-21T00:00:00.000Z");
  assert.equal(startOfTodayInCambodia(new Date("2026-12-21T17:00:00Z")).toISOString(), "2026-12-22T00:00:00.000Z");
});

test("speaker totals use every grouped segment and omit unnamed speakers", () => {
  assert.deepEqual(sumSpeakingTimeBySpeaker([
    { speakerName: "Sokha", _sum: { startMs: 5000, endMs: 65000 } },
    { speakerName: " Sokha ", _sum: { startMs: 0, endMs: 30000 } },
    { speakerName: "Dara", _sum: { startMs: 1000, endMs: 46000 } },
    { speakerName: null, _sum: { startMs: 0, endMs: 100000 } },
    { speakerName: "Invalid", _sum: { startMs: 9000, endMs: 1000 } }
  ]), [
    { name: "Sokha", seconds: 90 },
    { name: "Dara", seconds: 45 }
  ]);
});
