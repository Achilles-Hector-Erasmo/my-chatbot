// The Stop button of one reply (M1). The reply runs on the server, so Stop is a request of its own, not a closed connection.
// It needs the reply's id, which the server sends first: a Stop pressed before that waits for it.
type Post = (messageId: string) => Promise<{ ok: boolean; status: number }>;

const postStop: Post = (messageId) =>
  fetch("/api/chat/stop", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ messageId }),
  });

/** onFail: the server couldn't be asked, so the reply is still running and Stop can be pressed again. */
export function stopControl(onFail: () => void, post: Post = postStop) {
  let id: string | undefined;
  let pressed = false;

  async function ask() {
    if (!id) return;
    const res = await post(id).catch(() => null);
    if (res?.ok || res?.status === 404) return; // 404: it just ended by itself
    pressed = false;
    onFail();
  }

  return {
    get pressed() {
      return pressed;
    },
    /** The user pressed Stop. */
    press() {
      if (pressed) return;
      pressed = true;
      void ask();
    },
    /** The server sent the reply's id. */
    known(messageId: string) {
      id = messageId;
      if (pressed) void ask();
    },
  };
}
