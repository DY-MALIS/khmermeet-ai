"use client";

import { readJsonResponse } from "@/lib/read-json-response";

type UploadTicket = {
  uploadUrl?: string;
  objectPath?: string;
  audioUrl?: string;
  cleanupToken?: string;
  parts?: Array<{ objectPath: string; uploadUrl: string; start: number; end: number }>;
  error?: string;
};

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
  const initResponse = await fetch("/api/uploads/direct-init", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ext: extensionFor(blob.type, filename), size: blob.size, mimeType: blob.type, meetingId, room, inviteToken })
  });
  const ticket = await readJsonResponse<UploadTicket>(initResponse);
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
    return ticket.audioUrl;
  }
  if (!ticket.objectPath || !ticket.uploadUrl) throw new Error("Invalid audio upload ticket.");
  await putToSignedUrl(ticket.uploadUrl, blob, blob.type || "audio/webm");

  return ticket.audioUrl;
}

export async function uploadMediaDirect(file: File, onPartUploaded?: (current: number, total: number) => void): Promise<string> {
  return uploadRecordingDirect(file, file.name, undefined, undefined, undefined, onPartUploaded);
}
