"use client";
// Text input + Send; Send becomes Stop while streaming (aborts the fetch → message saved as interrupted).
import { useState } from "react";

type Props = { streaming: boolean; onSend: (text: string) => void; onStop: () => void };

export function Composer({ streaming, onSend, onStop }: Props) {
  const [text, setText] = useState("");

  function submit() {
    const trimmed = text.trim();
    if (!trimmed || streaming) return;
    onSend(trimmed);
    setText("");
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="flex gap-2 border-t p-4"
    >
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            submit();
          }
        }}
        rows={2}
        placeholder="Message… (Enter to send, Shift+Enter for a new line)"
        aria-label="Message"
        className="flex-1 resize-none rounded-md border bg-transparent p-2"
      />
      {streaming ? (
        <button type="button" onClick={onStop} className="rounded-md border px-4">
          Stop
        </button>
      ) : (
        <button type="submit" disabled={!text.trim()} className="rounded-md border px-4 disabled:opacity-50">
          Send
        </button>
      )}
    </form>
  );
}