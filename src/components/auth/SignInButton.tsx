"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function SignInButton() {
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function signIn() {
      setPending(true);
      setError(null);
      const { error } = await authClient.signIn.social({ provider: "google", callbackURL: "/" });
      // On success the browser is already navigating to Google; we only get here on failure.
      if (error) {
        setError(error.message ?? "Sign-in failed");
        setPending(false);
      }
    }

    return (
        <div className="flex flex-col items-center gap-2">
            <button 
            onClick={signIn} 
            disabled={pending} 
            className="rounded-md border px-4 py-2 font-medium disabled:opacity-50">
            {pending ? "Redirecting..." : "Sign in with Google"}    
            </button>
            {error && <p className="text-sm text-red-600">{error}</p>}
        </div>
    );
}