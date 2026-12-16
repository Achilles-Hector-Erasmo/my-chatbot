"use client";
// The landing page's one primary action: Google sign-in (Better Auth). On success the browser leaves for Google.
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { GoogleIcon } from "@/components/ui/icons";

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
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={signIn}
        disabled={pending}
        className="flex min-h-12 w-full items-center justify-center gap-3 rounded-lg bg-accent px-4 font-medium text-on-accent hover:opacity-90 disabled:opacity-60"
      >
        <span className="grid size-7 place-items-center rounded-md bg-white">
          <GoogleIcon className="size-4" />
        </span>
        {pending ? "Redirecting…" : "Continue with Google"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}