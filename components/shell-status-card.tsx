"use client";

import { authClient } from "@/lib/auth-client";
import { useBilingualText } from "@/lib/display-language";

export function ShellStatusCard({ user }: { user: { name: string; email: string } }) {
  const t = useBilingualText();
  return (
    <div className="mb-3 rounded-xl border border-white/10 bg-white/10 p-3">
      <p className="truncate text-sm font-semibold text-white">{user.name || user.email}</p>
      <p className="truncate text-xs text-emerald-100/70">{user.email}</p>
      <button
        type="button"
        onClick={async () => {
          // Better Auth's signOut only revokes the current session by
          // default (unlike Supabase, which defaulted to signing out every
          // session this account had anywhere) - exactly the "this browser
          // only" behavior already wanted here, with no scope option needed.
          await authClient.signOut();
          // Full reload, not router.push: a soft navigation keeps the React
          // tree and already-rendered signed-in shell alive, so the old
          // identity can still show through. Signing out is exactly the
          // moment that has to start from nothing. The Next rule below
          // prefers router.push() for internal links; that advice does not
          // hold for sign-out, which needs the client state gone.
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination
          window.location.href = "/login";
        }}
        className="mt-2 text-xs font-semibold text-[#f5cb3f] hover:underline"
      >
        {t("ចាកចេញពីគណនី", "Sign out")}
      </button>
    </div>
  );
}
