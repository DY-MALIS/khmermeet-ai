import { prisma } from "@/lib/prisma";
import { verifyInviteToken } from "@/lib/livekit-invite";

type RoomStore = {
  find: (room: string) => Promise<{ ownerId: string } | null>;
  claim: (room: string, ownerId: string) => Promise<void>;
};

const roomStore: RoomStore = {
  find: (room) => prisma.liveKitRoom.findUnique({ where: { room }, select: { ownerId: true } }),
  claim: async (room, ownerId) => { await prisma.liveKitRoom.create({ data: { room, ownerId } }); }
};

export async function liveKitRoomAccess(
  room: string, userId: string | null, inviteToken: unknown, store: RoomStore = roomStore
): Promise<"owner" | "invitee" | null> {
  const existing = await store.find(room);
  if (existing?.ownerId === userId && userId) return "owner";
  if (verifyInviteToken(room, inviteToken)) return "invitee";
  if (existing || !userId) return null;

  try {
    await store.claim(room, userId);
    return "owner";
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      const winner = await store.find(room);
      return winner?.ownerId === userId ? "owner" : null;
    }
    throw error;
  }
}
