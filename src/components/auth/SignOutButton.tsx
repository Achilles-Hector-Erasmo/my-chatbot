"use client";

import { authClient } from "@/lib/auth-client";

export function SignOutButton() {
    return (
        <button
        className="self-start text-sm underline"
        onClick={async () => {
            await authClient.signOut();
            // Full load on purpose: clears chat state that Cache Components keeps alive.
            // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full load intended
            window.location.assign("/sign-in");
        }}
        >
            Sign out
        </button>
    );
}