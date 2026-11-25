"use client";
// Full page load on purpose: Cache Components keeps hidden pages (and their chat state) alive, and after
// history.replaceState the router still thinks it is on "/", so a <Link href="/"> would not start a fresh chat.
export function NewChatButton() {
  return (
    <button
      type="button"
      onClick={() => {
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full load intended
        window.location.assign("/");
      }}
      className="m-3 rounded-md border px-3 py-2 text-left text-sm font-medium"
    >
      + New chat
    </button>
  );
}