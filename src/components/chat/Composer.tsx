"use client";
// Message box like Claude/ChatGPT: the text on top; below it, `leading` (the approval picker) on the left and Send on the right.
// Enter sends, Shift+Enter adds a line. While streaming, Send becomes Stop (the server ends the reply and saves what it has).
import { useState, type ReactNode } from "react";

export const MESSAGE_BOX_ID = "message-box"; // for giving it the focus (UserMessage)

type Props = { streaming: boolean; stopping: boolean; onSend: (text: string) => void; onStop: () => void; leading?: ReactNode };

export function Composer({ streaming, stopping, onSend, onStop, leading }: Props) {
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
      className="mx-auto w-full max-w-3xl px-4 pb-4"
    >
      {/* The whole box shows the focus ring, so the textarea itself doesn't need one */}
      <div className="rounded-2xl border border-line bg-surface p-2 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
        <textarea
          id={MESSAGE_BOX_ID}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          rows={2}
          placeholder="Ask about your calendar, tasks or email…"
          aria-label="Message (Enter to send, Shift+Enter for a new line)"
          className="block w-full resize-none bg-transparent px-2 py-1.5 placeholder:text-muted focus-visible:outline-none"
        />
        <div className="flex items-center justify-between gap-2">
          <div>{leading}</div>
          {streaming ? (
            <button
              type="button"
              onClick={onStop}
              disabled={stopping}
              className="min-h-11 rounded-lg border border-line px-4 font-medium hover:bg-hairline disabled:opacity-40"
            >
              {stopping ? "Stopping…" : "Stop"}
            </button>
          ) : (
            <button
              type="submit"
              disabled={!text.trim()}
              className="min-h-11 rounded-lg bg-accent px-4 font-medium text-on-accent hover:opacity-90 disabled:opacity-40"
            >
              Send
            </button>
          )}
        </div>
      </div>
    </form>
  );
}