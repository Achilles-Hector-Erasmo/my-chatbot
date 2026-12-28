import { describe, expect, it } from "vitest";
import { toolOutput } from "./tool-output";

const text = (value: string) => [{ type: "text" as const, text: value }];

describe("toolOutput", () => {
  it("prefers structuredContent, then reads the text as JSON", () => {
    expect(toolOutput({ content: text('{"a":1}'), structuredContent: { a: 2 } })).toEqual({ a: 2 });
    expect(toolOutput({ content: text('{"a":1}') })).toEqual({ a: 1 });
    expect(toolOutput({ content: text("Hello") })).toEqual({ text: "Hello" });
  });

  it("throws the tool's own error", () => {
    expect(() => toolOutput({ content: text("No access"), isError: true })).toThrow("No access");
    expect(() => toolOutput({ content: [], isError: true })).toThrow("The tool reported an error.");
  });
});
