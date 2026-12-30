export function shouldTranscribeMixedRecording(options: {
  hasMixedRecording: boolean;
  fresh: boolean;
  hasSavedMixedProgress: boolean;
  hasChronologicalSpeakerSegments: boolean;
  participantTrackCount: number;
  speakerCount: number;
}) {
  if (!options.hasMixedRecording) return false;
  // A continuation must use the same recording as the pass that saved the
  // audio windows. Switching to a participant track loses that progress.
  if (options.fresh || options.hasSavedMixedProgress) return true;
  // Full-call microphone files overlap in time. Concatenating two people's
  // complete files groups the conversation by person instead of speech order.
  if (!options.hasChronologicalSpeakerSegments && options.participantTrackCount > 1) return true;
  return !options.hasChronologicalSpeakerSegments &&
    (options.participantTrackCount === 0 || options.speakerCount > options.participantTrackCount);
}

// Display names are not unique: two people called "Sokha" still have two
// distinct microphone identities. The starting roster also records people
// whose track never made it to storage. Neither case may make one timed track
// look like a complete multi-person conversation.
export function expectedSpeakerTrackCount(smartNote: unknown, speakerCount: number, recordedIdentities: number) {
  const note = smartNote && typeof smartNote === "object" && !Array.isArray(smartNote)
    ? smartNote as Record<string, unknown>
    : {};
  const initialCount = Number(note.participantCount);
  const boundedInitialCount = Number.isSafeInteger(initialCount) && initialCount > 0 && initialCount <= 100
    ? initialCount
    : 0;
  return Math.max(1, boundedInitialCount, speakerCount, recordedIdentities);
}
