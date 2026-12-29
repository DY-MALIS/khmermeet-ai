import assert from "node:assert/strict";
import test from "node:test";
import { shouldTranscribeMixedRecording } from "./transcription-source";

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
