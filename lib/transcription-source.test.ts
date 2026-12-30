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
