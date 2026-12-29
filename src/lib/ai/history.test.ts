import type { Content, Part } from "@google/genai";
import { describe, expect, it } from "vitest";
import { appendParts, toGeminiContents, turnToContents } from "./history";

const text = (t: string): Part => ({ text: t });
const call = (id: string): Part => ({ functionCall: { id, name: "tasks_list", args: {} } });
const result = (id: string): Part => ({ functionResponse: { id, name: "tasks_list", response: { output: {} } } });

/** The rule Gemini enforces: every model entry with calls is followed by a user entry with one result per call. */
function callsHaveResults(contents: Content[]) {
  return contents.every((c, i) => {
    const calls = c.parts?.filter((p) => p.functionCall) ?? [];
    if (calls.length === 0) return true;
    const next = contents[i + 1];
    const results = next?.parts?.filter((p) => p.functionResponse) ?? [];
    return c.role === "model" && next?.role === "user" && results.length === calls.length;
  });
}

describe("turnToContents", () => {
  it("puts tool results in their own user entry", () => {
    const contents = turnToContents([text("Let me check."), call("a"), result("a"), text("You have 2 tasks.")]);
    expect(contents.map((c) => c.role)).toEqual(["model", "user", "model"]);
    expect(callsHaveResults(contents)).toBe(true);
  });

  it("keeps two calls from the same step together", () => {
    const contents = turnToContents([call("a"), call("b"), result("a"), result("b"), text("Done.")]);
    expect(contents.map((c) => [c.role, c.parts?.length])).toEqual([
      ["model", 2],
      ["user", 2],
      ["model", 1],
    ]);
    expect(callsHaveResults(contents)).toBe(true);
  });

  it("handles a turn with no tools", () => {
    expect(turnToContents([text("Hi!")])).toEqual([{ role: "model", parts: [{ text: "Hi!" }] }]);
  });
});

describe("toGeminiContents", () => {
  it("replays a saved conversation with a tool step in the right order", () => {
    const contents = toGeminiContents([
      { role: "user", content: "What tasks do I have?", parts: null },
      { role: "assistant", content: "You have 2 tasks.", parts: [call("a"), result("a"), text("You have 2 tasks.")] },
      { role: "user", content: "Thanks", parts: null },
    ]);
    expect(contents.map((c) => c.role)).toEqual(["user", "model", "user", "model", "user"]);
    expect(callsHaveResults(contents)).toBe(true);
  });

  it("skips empty rows (a reply stopped before anything arrived)", () => {
    const contents = toGeminiContents([
      { role: "user", content: "hello", parts: null },
      { role: "assistant", content: "", parts: [] },
    ]);
    expect(contents).toHaveLength(1);
  });
});

describe("appendParts", () => {
  it("glues streamed text pieces together", () => {
    const parts: Part[] = [];
    appendParts(parts, [text("Hel")]);
    appendParts(parts, [text("lo")]);
    expect(parts).toEqual([{ text: "Hello" }]);
  });

  it("never merges a part that carries a thought signature", () => {
    const parts: Part[] = [];
    appendParts(parts, [text("Hi")]);
    appendParts(parts, [{ text: "", thoughtSignature: "c2ln" }]);
    expect(parts).toHaveLength(2);
    expect(parts[1].thoughtSignature).toBe("c2ln");
  });
});

describe("toGeminiContents after a Retry", () => {
  const row = (role: "user" | "assistant", content: string) => ({ role, content, parts: null });
  const texts = (...rows: ReturnType<typeof row>[]) => toGeminiContents(rows).map((c) => `${c.role}: ${c.parts?.[0].text}`);

  it("repeats the question after the cut-off reply, so Gemini answers it", () => {
    expect(texts(row("user", "Q"), row("assistant", "Hel"))).toEqual(["user: Q", "model: Hel", "user: Q"]);
  });

  it("repeats it between two replies to the same question, in later turns too", () => {
    expect(texts(row("user", "Q"), row("assistant", "Hel"), row("assistant", "Hello"), row("user", "Q2"))).toEqual([
      "user: Q", "model: Hel", "user: Q", "model: Hello", "user: Q2",
    ]);
  });

  it("skips an empty reply without repeating anything", () => {
    expect(texts(row("user", "Q"), row("assistant", ""), row("assistant", "Hello"), row("user", "Q2"))).toEqual(["user: Q", "model: Hello", "user: Q2"]);
  });
});
