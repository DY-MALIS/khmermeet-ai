import { createHmac } from "node:crypto";

// A browser keeps its private join nonce across a leave/rejoin. LiveKit then
// replaces its old connection instead of counting a briefly stale session as
// another person. The nonce is never the identity itself or a credential.
export function liveKitParticipantIdentity(role: "host" | "guest", name: string, room: string, nonce: unknown, secret: string) {
  const validNonce = typeof nonce === "string" && /^[0-9a-f-]{36}$/i.test(nonce) ? nonce : crypto.randomUUID();
  const suffix = createHmac("sha256", secret).update(`${role}:${room}:${name}:${validNonce}`).digest("hex").slice(0, 32);
  return `${role}-${name.replace(/\s+/g, "-").toLowerCase().slice(0, 30)}-${suffix}`;
}
