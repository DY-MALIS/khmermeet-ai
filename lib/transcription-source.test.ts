import assert from "node:assert/strict";
import test from "node:test";
import { expectedSpeakerTrackCount, shouldTranscribeMixedRecording } from "./transcription-source";

test("counts participants with duplicate display names separately", () => {
  assert.equal(expectedSpeakerTrackCount({ participantCount: 2 }, 1, 1), 2);
  assert.equal(expectedSpeakerTrackCount({ participantCount: 2 }, 1, 2), 2);
});

test("counts late recorded participants beyond the starting roster", () => {
  assert.equal(expectedSpeakerTrackCount({ participantCount: 1 }, 1, 3), 3);
});

test("continues saved mixed audio windows even when one participant track exists", () => {
  assert.equal(shouldTranscribeMixedRecording({
    hasMixedRecording: true,
    fresh: false,
    hasSavedMixedProgress: true,
    hasChronologicalSpeakerSegments: false,
    participantTrackCount: 1,
    speakerCount: 1
  }), true);
});

test("keeps the usual participant-track preference without mixed progress", () => {
  assert.equal(shouldTranscribeMixedRecording({
    hasMixedRecording: true,
    fresh: false,
    hasSavedMixedProgress: false,
    hasChronologicalSpeakerSegments: false,
    participantTrackCount: 1,
    speakerCount: 1
  }), false);
});

test("uses chronological mixed audio when two people recorded overlapping full-call tracks", () => {
  assert.equal(shouldTranscribeMixedRecording({
    hasMixedRecording: true,
    fresh: false,
    hasSavedMixedProgress: false,
    hasChronologicalSpeakerSegments: false,
    participantTrackCount: 2,
    speakerCount: 2
  }), true);
});

test("keeps timed speaker tracks when every speaker has chronological audio", () => {
  assert.equal(shouldTranscribeMixedRecording({
    hasMixedRecording: true,
    fresh: false,
    hasSavedMixedProgress: false,
    hasChronologicalSpeakerSegments: true,
    participantTrackCount: 2,
    speakerCount: 2
  }), false);
});
