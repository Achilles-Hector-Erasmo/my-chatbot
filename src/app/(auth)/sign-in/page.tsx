// FR-1: "Sign in with Google" page. Phase 1.
// TODO: button that calls authClient.signIn.social({ provider: "google" }) from @/lib/auth-client.
import { SignInButton } from "@/components/auth/SignInButton";

export default function SignInPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6">
      <h1 className="text-2xl font-semibold">Sign in</h1>
      <SignInButton />
    </main>
  )
}
