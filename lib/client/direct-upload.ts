"use client";

import { readJsonResponse } from "@/lib/read-json-response";

type UploadTicket = {
  uploadUrl?: string;
  objectPath?: string;
  audioUrl?: string;
  duplicate?: boolean;
  cleanupToken?: string;
  parts?: Array<{ objectPath: string; uploadUrl: string; start: number; end: number }>;
  error?: string;
};

// Hashed client-side so /api/uploads/direct-init can recognize a retry of
// this exact recording before any bytes are re-uploaded (see the hash
// check in that route's POST handler). Costs one full read of the blob -
// worth it for recordings that run long enough to make a silent duplicate
// upload expensive to leave sitting in storage.
async function sha256Hex(blob: Blob) {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export function isStorageFileTooLarge(error: unknown) {
  if (!(error instanceof Error)) return false;
  const statusCode = (error as Error & { statusCode?: string | number }).statusCode;
  return Number(statusCode) === 413 || /object exceeded the maximum allowed size/i.test(error.message);
}

function extensionFor(mimeType: string, filename?: string) {
  const nameExt = filename?.split(".").pop()?.replace(/[^a-z0-9]/gi, "").toLowerCase();
  if (nameExt && nameExt.length <= 8) return nameExt;
  if (mimeType.includes("mp4")) return "m4a";
  if (mimeType.includes("webm")) return "webm";
  if (mimeType.includes("mpeg")) return "mp3";
  return "audio";
}

async function putToSignedUrl(uploadUrl: string, body: Blob, contentType: string) {
  const response = await fetch(uploadUrl, { method: "PUT", body, headers: { "Content-Type": contentType } });
  if (!response.ok) {
    const error = new Error(`Direct upload failed (${response.status}).`) as Error & { statusCode?: number };
    error.statusCode = response.status;
    throw error;
  }
}

// Uploads a recording blob straight from the browser to object storage via a
// presigned PUT url, bypassing Vercel's hard 4.5MB request-body limit
// entirely (the blob never passes through our own API). The signed url is
// self-contained (auth baked into its query string), so this is a plain
// fetch() - no storage SDK needed client-side.
export async function uploadRecordingDirect(
  blob: Blob,
  filename?: string,
  meetingId?: string,
  room?: string,
  inviteToken?: string,
  onPartUploaded?: (current: number, total: number) => void
): Promise<string> {
  // Best-effort: hashing is what lets a retry skip re-uploading, but this
  // recording has already finished and, for a large track/call recording,
  // has no server-relay fallback if this throws (missing crypto.subtle on
  // a non-HTTPS origin, a transient out-of-memory reading a huge blob a
  // second time, ...). A hashing failure must degrade to "upload normally,
  // no dedup this time" rather than lose the recording.
  const hash = await sha256Hex(blob).catch(() => null);
  const initResponse = await fetch("/api/uploads/direct-init", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ext: extensionFor(blob.type, filename), size: blob.size, mimeType: blob.type, meetingId, room, inviteToken, hash })
  });
  const ticket = await readJsonResponse<UploadTicket>(initResponse);
  // These exact bytes are already stored (almost always this same upload
  // retried) - reuse that audioUrl instead of uploading a second copy.
  if (ticket.duplicate && ticket.audioUrl) return ticket.audioUrl;
  if (!initResponse.ok || !ticket.audioUrl || (!ticket.parts?.length && (!ticket.uploadUrl || !ticket.objectPath))) {
    throw new Error(ticket.error ?? "Could not prepare a direct upload.");
  }

  if (ticket.parts?.length) {
    try {
      for (const [index, part] of ticket.parts.entries()) {
        if (!part.uploadUrl || !part.objectPath || part.start < 0 || part.end <= part.start || part.end > blob.size) {
          throw new Error("Invalid audio upload ticket.");
        }
        await putToSignedUrl(part.uploadUrl, blob.slice(part.start, part.end), "application/octet-stream");
        onPartUploaded?.(index + 1, ticket.parts.length);
      }
    } catch (error) {
      if (ticket.cleanupToken) {
        await fetch("/api/uploads/direct-init", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ audioUrl: ticket.audioUrl, cleanupToken: ticket.cleanupToken })
        }).catch(() => undefined);
      }
      throw error;
    }
    await confirmDirectUpload(hash, ticket.audioUrl, blob.size, meetingId, room, inviteToken);
    return ticket.audioUrl;
  }
  if (!ticket.objectPath || !ticket.uploadUrl) throw new Error("Invalid audio upload ticket.");
  await putToSignedUrl(ticket.uploadUrl, blob, blob.type || "audio/webm");

  await confirmDirectUpload(hash, ticket.audioUrl, blob.size, meetingId, room, inviteToken);
  return ticket.audioUrl;
}

export async function uploadMediaDirect(file: File, onPartUploaded?: (current: number, total: number) => void): Promise<string> {
  return uploadRecordingDirect(file, file.name, undefined, undefined, undefined, onPartUploaded);
}

// Tells the server which audioUrl these now-uploaded bytes ended up at, so
// the next retry of this same recording can be recognized before it's
// re-uploaded (see the hash check in direct-init's POST handler). Best-
// effort: the recording itself already succeeded by the time this runs, so
// a failure here must never surface as a failed upload.
async function confirmDirectUpload(
  hash: string | null,
  audioUrl: string,
  size: number,
  meetingId?: string,
  room?: string,
  inviteToken?: string
) {
  if (!hash) return;
  await fetch("/api/uploads/direct-init", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ hash, audioUrl, size, meetingId, room, inviteToken })
  }).catch(() => undefined);
}
