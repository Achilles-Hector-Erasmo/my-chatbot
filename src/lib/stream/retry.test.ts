import { describe, expect, it } from "vitest";
import { isAlreadyAsked, isEmptyReply } from "./retry";

describe("isAlreadyAsked", () => {
  const question = { role: "user", content: "List my tasks", status: "complete" };
  const reply = (status: string) => ({ role: "assistant", content: "Your", status });

  it("is true when the question is last: the failed reply saved nothing", () => {
    expect(isAlreadyAsked([question], "List my tasks")).toBe(true);
  });

  it("is true past every reply that was cut off, however many there are", () => {
    expect(isAlreadyAsked([question, reply("interrupted")], "List my tasks")).toBe(true); // a database row
    expect(isAlreadyAsked([question, reply("cut_off"), reply("cut_off")], "List my tasks")).toBe(true); // bubbles
    expect(isAlreadyAsked([question, reply("streaming")], "List my tasks")).toBe(true); // its server died
  });

  it("is false once a reply was finished: asking the same again is a new question", () => {
    expect(isAlreadyAsked([question, reply("complete")], "List my tasks")).toBe(false);
    expect(isAlreadyAsked([question, reply("awaiting_approval")], "List my tasks")).toBe(false);
  });

  it("is false for different text or an empty chat", () => {
    expect(isAlreadyAsked([question], "List my events")).toBe(false);
    expect(isAlreadyAsked([], "List my tasks")).toBe(false);
  });
});

describe("isEmptyReply", () => {
  const reply = { role: "assistant", content: "", parts: null, status: "interrupted" };

  it("is empty when it ended, or was cut off, before producing anything", () => {
    expect(isEmptyReply(reply)).toBe(true);
    expect(isEmptyReply({ ...reply, parts: [], status: "streaming" })).toBe(true);
  });

  it("is not empty with text or parts, and never a question or a finished reply", () => {
    expect(isEmptyReply({ ...reply, content: "Photosynthesis is" })).toBe(false);
    expect(isEmptyReply({ ...reply, parts: [{ text: "" }] })).toBe(false);
    expect(isEmptyReply({ ...reply, role: "user" })).toBe(false);
    expect(isEmptyReply({ ...reply, status: "complete" })).toBe(false);
  });
});
