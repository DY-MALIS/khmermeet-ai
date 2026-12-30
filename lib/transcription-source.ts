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
