"use client";
// Sign out, then a full load of /sign-in (clears chat state that Cache Components keeps alive).
import { authClient } from "@/lib/auth-client";

export function SignOutButton() {
  return (
    <button
      type="button"
      onClick={async () => {
        await authClient.signOut();
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full load intended
        window.location.assign("/sign-in");
      }}
      className="min-h-11 shrink-0 rounded-lg px-3 text-sm text-muted hover:bg-hairline hover:text-ink"
    >
      Sign out
    </button>
  );
}