import { prisma } from "@/lib/prisma";

// A recording URL belongs to one meeting. Sharing it across meetings lets
// deleting one tenant's meeting remove another tenant's audio object.
export async function recordingLinkedElsewhere(audioUrl: string, meetingId?: string, db = prisma) {
  const [meeting, segment] = await Promise.all([
    db.meeting.findFirst({
      where: { audioUrl, ...(meetingId ? { id: { not: meetingId } } : {}) },
      select: { id: true }
    }),
    db.meetingTranscriptSegment.findFirst({
      where: { audioUrl, ...(meetingId ? { meetingId: { not: meetingId } } : {}) },
      select: { id: true }
    })
  ]);
  return Boolean(meeting || segment);
}
