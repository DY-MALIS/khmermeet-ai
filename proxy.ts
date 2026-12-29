import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

// Routes/prefixes that must stay reachable without a session: the two
// DB/provider health probes that the login form and recorder call before a
// session can exist, plus LiveKit/upload/track-recording endpoints a guest
// (invite-link only, no account) also needs to reach.
const PUBLIC_API_PREFIXES = [
  "/api/auth",
  "/api/health",
  "/api/openrouter-health",
  "/api/livekit-token",
  "/api/livekit-room-status",
  "/api/uploads/direct-init"
];
const PUBLIC_APP_ASSETS = new Set([
  "/manifest.webmanifest",
  "/icon.svg",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
  "/home-meeting-team.webp",
  "/login-khmermeet-hero.webp",
  "/login-angkor-footer.webp"
]);
const PUBLIC_PAGES = new Set(["/", "/privacy", "/terms", "/robots.txt", "/sitemap.xml"]);
const PROTECTED_PAGES = ["/dashboard", "/meetings", "/upload", "/transcripts", "/summaries", "/text-to-speech", "/voices", "/studio", "/settings", "/billing", "/ai-workspace"];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isApi = pathname.startsWith("/api/");

  if (PUBLIC_APP_ASSETS.has(pathname)) return NextResponse.next();
  // The root path is the public marketing homepage (app/page.tsx), which
  // already redirects a signed-in visitor to /dashboard itself - a logged-out
  // visitor must be able to reach it instead of bouncing straight to /login.
  if (PUBLIC_PAGES.has(pathname)) return NextResponse.next();

  if (isApi && PUBLIC_API_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return NextResponse.next();
  }
  if (isApi && /^\/api\/meetings\/[^/]+\/(register-track-recording|transcribe-stored-segment)$/.test(pathname)) {
    return NextResponse.next();
  }
  if (pathname === "/meetings/call" && request.nextUrl.searchParams.has("room") && request.nextUrl.searchParams.has("invite")) {
    return NextResponse.next();
  }

  // getSessionCookie is a presence/signature check only - it does not hit the
  // database (Better Auth's own docs call this out explicitly: "THIS IS NOT
  // SECURE" as an authorization check on its own). That's fine here: it's
  // only used for the redirect-to-/login UX, and every page/route below
  // still calls requireUser()/getOptionalUser() (lib/session.ts), which does
  // a real, database-backed session lookup - same defence-in-depth split the
  // Supabase version of this file used (full revalidation there happened in
  // middleware; here it happens one layer in, but the real gate is identical).
  const hasSession = getSessionCookie(request);
  if (hasSession) return NextResponse.next();

  // API routes are called via fetch() from client components expecting JSON -
  // redirecting them to an HTML login page would break every caller's
  // response parsing, so they get a plain 401 instead.
  if (isApi) {
    return NextResponse.json({ error: "សូម login មុននឹងបន្ត។" }, { status: 401 });
  }

  // Let Next.js render its public 404 for unknown URLs and static files.
  if (!PROTECTED_PAGES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return NextResponse.next();
  }

  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("from", pathname);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|login).*)"]
};
