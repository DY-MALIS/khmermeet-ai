import assert from "node:assert/strict";
import test from "node:test";
import type { prisma } from "../lib/prisma";
import { recordingLinkedElsewhere } from "../lib/recording-link";

test("a recording attached to account A's meeting cannot be reused by account B", async () => {
  const url = "/api/storage/vault/audio/shared.webm";
  const meetings = [{ id: "meeting-a", audioUrl: url }];
  const segments = [{ id: "segment-a", meetingId: "meeting-a", audioUrl: url }];
  const db = {
    meeting: {
      findFirst: async ({ where }: { where: { audioUrl: string; id?: { not: string } } }) =>
        meetings.find((meeting) => meeting.audioUrl === where.audioUrl && meeting.id !== where.id?.not) ?? null
    },
    meetingTranscriptSegment: {
      findFirst: async ({ where }: { where: { audioUrl: string; meetingId?: { not: string } } }) =>
        segments.find((segment) => segment.audioUrl === where.audioUrl && segment.meetingId !== where.meetingId?.not) ?? null
    }
  } as unknown as typeof prisma;

  assert.equal(await recordingLinkedElsewhere(url, "meeting-b", db), true);
  assert.equal(await recordingLinkedElsewhere(url, "meeting-a", db), false);
  assert.equal(await recordingLinkedElsewhere("/api/storage/vault/audio/new.webm", "meeting-b", db), false);
});
