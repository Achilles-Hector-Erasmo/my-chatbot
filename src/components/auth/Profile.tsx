// Sidebar bottom row (like Claude/ChatGPT/Gemini): initials, name, Sign out. The email shows only as a tooltip.
// Server component; render it inside <Suspense> (Cache Components: the session is request data).
import { requireUser } from "@/lib/session";
import { SignOutButton } from "./SignOutButton";

export async function Profile() {
  const user = await requireUser();
  const name = user.name || user.email;
  return <ProfileRow name={name} email={user.email} />;
}

/** "Ada Lovelace" → "AL". */
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();

export function ProfileRow({ name, email }: { name: string; email: string }) {
  return (
    <div className="flex shrink-0 items-center gap-3 border-t px-3 py-2">
      <span
        aria-hidden="true"
        className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-sm font-semibold text-on-accent"
      >
        {initials(name)}
      </span>
      <span title={email} className="min-w-0 flex-1 truncate text-sm font-medium">
        {name}
      </span>
      <SignOutButton />
    </div>
  );
}