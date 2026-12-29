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
  return !options.hasChronologicalSpeakerSegments &&
    (options.participantTrackCount === 0 || options.speakerCount > options.participantTrackCount);
}
