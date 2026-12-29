import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ownerWhere, requireUser } from "@/lib/session";
import { isRecentLiveMeeting } from "@/lib/meeting-duration";
import { isPlaceholderParticipantName } from "@/lib/storage";

export const dynamic = "force-dynamic";

// Keep guests who join after recording starts in the saved roster, including
// guests who never publish a microphone track.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const meeting = await prisma.meeting.findFirst({ where: { id, ...ownerWhere(user) } });
  if (!meeting || !isRecentLiveMeeting(meeting)) {
    return NextResponse.json({ error: "Live meeting not found." }, { status: 404 });
  }
  const body = await request.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
  if (!name || isPlaceholderParticipantName(name)) {
    return NextResponse.json({ error: "A participant name is required." }, { status: 400 });
  }
  await prisma.meeting.updateMany({
    where: { id, NOT: { speakerNames: { has: name } } },
    data: { speakerNames: { push: name } }
  });
  return NextResponse.json({ saved: true });
}
