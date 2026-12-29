import { describe, expect, it } from "vitest";
import { activeLine, lineTo, newestEnd, versionsOf, withParents } from "./branches";

// "q…" is a question, "a…" a reply.
const row = (id: string, parentId: string | null = null) => ({ id, role: id.startsWith("q") ? "user" : "assistant", parentId });
const ids = (rows: { id: string }[] | null) => rows?.map((r) => r.id).join(" ") ?? null;

// q1 ─ a1 ┬ q2  ─ a2  ─ q3 ─ a3
//         └ q2b ─ a2b ┬ q4  ─ a4
//                     └ q4b ─ a4b
// q1b ─ a1b                         (the first question, edited)
// Saved in this order: after q2b was edited, the user went back to the first version and asked q3.
const chat = [
  row("q1"),
  row("a1", "q1"),
  row("q2", "a1"),
  row("a2", "q2"),
  row("q2b", "a1"),
  row("a2b", "q2b"),
  row("q4", "a2b"),
  row("a4", "q4"),
  row("q4b", "a2b"),
  row("a4b", "q4b"),
  row("q3", "a2"),
  row("a3", "q3"),
  row("q1b"),
  row("a1b", "q1b"),
];
const oldChat = [row("q1"), row("a1"), row("q2"), row("a2")]; // saved before M2: no parents

describe("lineTo", () => {
  it("follows only the version of the given message", () => {
    expect(ids(lineTo(chat, "a3"))).toBe("q1 a1 q2 a2 q3 a3");
    expect(ids(lineTo(chat, "a4"))).toBe("q1 a1 q2b a2b q4 a4");
    expect(ids(lineTo(chat, "a4b"))).toBe("q1 a1 q2b a2b q4b a4b");
    expect(ids(lineTo(chat, "a1b"))).toBe("q1b a1b");
  });

  it("can end in the middle", () => {
    expect(ids(lineTo(chat, "a1"))).toBe("q1 a1");
  });

  it("is empty before the first message", () => {
    expect(lineTo(chat, null)).toEqual([]);
  });

  it("gives null for a message that isn't in this chat", () => {
    expect(lineTo(chat, "other")).toBeNull();
    expect(lineTo([row("a1", "gone")], "a1")).toBeNull();
  });
});

describe("withParents", () => {
  it("makes one line of a chat from before M2", () => {
    expect(withParents(oldChat, null).map((r) => r.parentId)).toEqual([null, "q1", "a1", "q2"]);
  });

  it("leaves a chat with an active leaf alone, also when an edited first question has no parent", () => {
    expect(withParents(chat, "a1b")).toBe(chat);
  });
});

describe("activeLine", () => {
  it("shows the version that was chosen", () => {
    expect(ids(activeLine(chat, "a4"))).toBe("q1 a1 q2b a2b q4 a4");
  });

  it("shows every message of a chat from before M2", () => {
    expect(ids(activeLine(oldChat, null))).toBe("q1 a1 q2 a2");
  });

  it("shows the newest message's line if the active leaf is missing", () => {
    expect(ids(activeLine(chat, "gone"))).toBe("q1b a1b");
  });

  it("is empty for a chat without messages", () => {
    expect(activeLine([], null)).toEqual([]);
    expect(activeLine([], "gone")).toEqual([]);
  });
});

describe("versionsOf", () => {
  it("lists the versions of a question, oldest first, whichever one is asked for", () => {
    expect(versionsOf(chat, "q2")).toEqual(["q2", "q2b"]);
    expect(versionsOf(chat, "q2b")).toEqual(["q2", "q2b"]);
  });

  it("works for the first question and inside another version", () => {
    expect(versionsOf(chat, "q1")).toEqual(["q1", "q1b"]);
    expect(versionsOf(chat, "q4b")).toEqual(["q4", "q4b"]);
  });

  it("gives only the question itself if it was never edited", () => {
    expect(versionsOf(chat, "q3")).toEqual(["q3"]);
  });

  it("doesn't count a Retry's reply that follows the same message as a question", () => {
    const rows = [row("q1"), row("a1", "q1"), row("a1retry", "a1"), row("q2", "a1")];
    expect(versionsOf(rows, "q2")).toEqual(["q2"]);
  });

  it("is empty for a reply and for an unknown message", () => {
    expect(versionsOf(chat, "a1")).toEqual([]);
    expect(versionsOf(chat, "other")).toEqual([]);
  });

  it("finds no versions in a chat from before M2", () => {
    expect(versionsOf(withParents(oldChat, null), "q2")).toEqual(["q2"]);
  });
});

describe("newestEnd", () => {
  it("goes to the newest message below a version", () => {
    expect(newestEnd(chat, "q2")).toBe("a3");
    expect(newestEnd(chat, "q2b")).toBe("a4b");
    expect(newestEnd(chat, "q1b")).toBe("a1b");
  });

  it("crosses versions further down: the newest one counts", () => {
    expect(newestEnd(chat, "q1")).toBe("a3"); // saved after a4b
  });

  it("is the message itself if nothing follows it", () => {
    expect(newestEnd(chat, "a4")).toBe("a4");
  });
});
