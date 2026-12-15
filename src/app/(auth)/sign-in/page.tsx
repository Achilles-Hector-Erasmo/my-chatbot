// "/sign-in" = the landing page (FR-1): app name, what it does, one primary action, one privacy line.
// A server component: the only browser JavaScript here is the Google button.
import type { Metadata } from "next";
import { SignInButton } from "@/components/auth/SignInButton";

export const metadata: Metadata = { title: "Sign in" }; // tab: "Sign in · my-chatbot"

export default function SignInPage() {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-2xl border bg-surface p-8 text-center">
        <h1 className="text-3xl font-semibold tracking-tight">my-chatbot</h1>
        <p className="mt-2 text-muted">AI Productivity Scheduler Assistant</p>

        <p className="mt-10 mb-3 text-sm font-medium">Sign in to get started</p>
        <SignInButton />

        <p className="mt-6 text-xs text-muted">
          Reads your Calendar, Gmail and Tasks only when you ask. By default, every change waits for your approval.
        </p>
      </div>
    </main>
  );
}