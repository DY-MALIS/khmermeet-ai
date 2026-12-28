import { createHmac, timingSafeEqual } from "crypto";
import { LIVE_RECORDING_REGISTRATION_WINDOW_MS } from "@/lib/meeting-duration";

// A host can share a waiting-room link up to a week before the call. Keep
// the token valid through a maximum-length call and its recording upload.
const INVITE_TOKEN_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000 + LIVE_RECORDING_REGISTRATION_WINDOW_MS;

export function cleanRoomName(value: unknown) {
  const room = typeof value === "string" ? value.trim().toUpperCase() : "";
  return room.replace(/[^A-Z0-9_-]/g, "").slice(0, 64);
}

// Signing key for guest invite links. This used to prefer NEXTAUTH_SECRET,
// a leftover from the auth system removed in ba5ab16 that only still works
// because the variable happens to remain set in production - deleting that
// dead variable would have silently invalidated every invite link already
// out there, locking guests out of calls in progress. Signing now uses
// LIVEKIT_API_SECRET, which is present anywhere calls work at all.
function inviteSigningSecret() {
  return process.env.LIVEKIT_API_SECRET || "khmermeet-local-invite-secret";
}

// Keys a signature is still *accepted* under, so links minted before the
// switch above keep working for their full lifetime and NEXTAUTH_SECRET can
// be removed from the environment whenever without a breakage window.
function acceptedInviteSecrets() {
  return [inviteSigningSecret(), process.env.NEXTAUTH_SECRET].filter(
    (secret): secret is string => Boolean(secret)
  );
}

function signInviteWith(secret: string, room: string, expiresAt: number, issuerId?: string) {
  return createHmac("sha256", secret).update(`${room}.${expiresAt}${issuerId ? `.${issuerId}` : ""}`).digest("base64url");
}

export function createInviteToken(room: string, issuerId?: string) {
  const expiresAt = Date.now() + INVITE_TOKEN_LIFETIME_MS;
  return `${room}.${expiresAt}${issuerId ? `.${issuerId}` : ""}.${signInviteWith(inviteSigningSecret(), room, expiresAt, issuerId)}`;
}

export function verifyInviteToken(roomValue: unknown, value: unknown) {
  const room = cleanRoomName(roomValue);
  if (!room || typeof value !== "string") return false;
  const parts = value.split(".");
  if (parts.length !== 3 && parts.length !== 4) return false;
  const [tokenRoom, expiresAtText] = parts;
  const issuerId = parts.length === 4 ? parts[2] : undefined;
  const signature = parts.at(-1);
  const expiresAt = Number(expiresAtText);
  if (tokenRoom !== room || !Number.isFinite(expiresAt) || expiresAt < Date.now() || !signature || (parts.length === 4 && !issuerId)) return false;

  const actual = Buffer.from(signature);
  // Every candidate is compared even after a match so the work done doesn't
  // depend on which key matched.
  return acceptedInviteSecrets().reduce((matched, secret) => {
    const expected = Buffer.from(signInviteWith(secret, room, expiresAt, issuerId));
    const equal = expected.length === actual.length && timingSafeEqual(expected, actual);
    return matched || equal;
  }, false);
}

export function verifiedInviteIssuer(room: unknown, token: unknown) {
  if (!verifyInviteToken(room, token) || typeof token !== "string") return null;
  const parts = token.split(".");
  return parts.length === 4 ? parts[2] : null;
}

export function meetingLiveRoom(smartNote: unknown) {
  if (!smartNote || typeof smartNote !== "object" || Array.isArray(smartNote)) return "";
  const value = (smartNote as Record<string, unknown>).liveRoom;
  return typeof value === "string" ? cleanRoomName(value) : "";
}

export function verifyMeetingInviteToken(smartNote: unknown, roomValue: unknown, token: unknown) {
  const storedRoom = meetingLiveRoom(smartNote);
  return Boolean(storedRoom) && cleanRoomName(roomValue) === storedRoom && verifyInviteToken(storedRoom, token);
}
