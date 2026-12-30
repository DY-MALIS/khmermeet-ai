import { prisma } from "@/lib/prisma";
import type { StoredChunkTranscripts } from "@/lib/storage";

// The mixed recording can take several serverless requests to transcribe.
// Persist each finished window so a retry starts where the last one stopped.
export function meetingChunkStore(meetingId: string): StoredChunkTranscripts {
  return {
    load: async (totalChunks: number) => {
      const rows = await prisma.meetingAudioChunk.findMany({
        where: { meetingId, totalChunks },
        select: { chunkIndex: true, text: true }
      });
      const stored: Record<number, string> = {};
      for (const row of rows) stored[row.chunkIndex] = row.text;
      return stored;
    },
    save: async (chunkIndex: number, totalChunks: number, text: string) => {
      await prisma.meetingAudioChunk.upsert({
        where: { meetingId_chunkIndex: { meetingId, chunkIndex } },
        create: { meetingId, chunkIndex, totalChunks, text },
        update: { totalChunks, text }
      });
    }
  };
}
