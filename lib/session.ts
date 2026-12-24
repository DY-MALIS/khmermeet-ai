import { headers } from "next/headers";
import { cache } from "react";
import { auth } from "@/lib/auth";

const adminEmails = new Set([
  "dymalis88@gmail.com"
]);

export function isAdminEmail(email: string | null | undefined) {
  return adminEmails.has((email ?? "").trim().toLowerCase());
}

export function ownerWhere(user: { id: string; email?: string | null }) {
  return isAdminEmail(user.email) ? {} : { createdById: user.id };
}

export function meetingOwnerWhere(user: { id: string; email?: string | null }) {
  return isAdminEmail(user.email) ? {} : { meeting: { createdById: user.id } };
}

// Unlike ownerWhere/meetingOwnerWhere, these never widen for the admin
// account - the dashboard and tasks list are personal views of one user's
// own work, not a support tool, so they must stay scoped to that one
// account (and stay identical to each other) regardless of who is signed in.
export function myOwnerWhere(user: { id: string }) {
  return { createdById: user.id };
}

export function myMeetingOwnerWhere(user: { id: string }) {
  return { meeting: { createdById: user.id } };
}

// middleware.ts already blocks any request under this app from reaching a
// page/action/API route without a valid session, so a missing session here
// means the two are out of sync (e.g. a route not covered by the middleware
// matcher) rather than an expected user-facing case.
export async function requireUser() {
  const user = await getOptionalUser();
  if (!user) {
    throw new Error("Unauthorized: no active session. Please log in again.");
  }
  return user;
}

// auth.api.getSession looks the session token up against the database (via
// the Session table), not just the cookie, so this still revalidates on
// every call the same way the old Supabase getUser() did. Better Auth owns
// the `User` table directly (see lib/auth.ts modelName mapping) and
// auto-links a Google sign-in to an existing User row by email, so there is
// no separate "create the matching Prisma row" step the way
// app/auth/callback/route.ts used to need for Supabase.
export const getOptionalUser = cache(async function getOptionalUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return null;
  const { id, name, email } = session.user;
  return {
    id,
    name: name || email,
    email,
    isAdmin: isAdminEmail(email)
  };
});
