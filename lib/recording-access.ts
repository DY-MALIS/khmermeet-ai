// Legacy LiveKit Egress jobs are not stored with an owner or meeting ID.
// Until they are, only the application operator may address them by ID.
export function canManageLegacyEgress(user: { isAdmin: boolean }) {
  return user.isAdmin === true;
}

export function isEgressSegmentForMeeting(audioUrl: string | null, objectPath: string) {
  const prefix = "/api/storage/";
  if (!audioUrl?.startsWith(prefix) || !audioUrl.endsWith(".m4a")) return false;
  const recordingPath = audioUrl.slice(prefix.length, -".m4a".length);
  if (!recordingPath.startsWith("vault/livekit-egress/") || recordingPath.includes("..")) return false;
  return objectPath.startsWith(`${recordingPath}/segments/`) && !objectPath.includes("..");
}
