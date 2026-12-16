import { describe, expect, it } from "vitest";
import { parseBlocks, parseInline } from "./markdown";

const text = (v: string) => ({ t: "text", v });

describe("parseInline", () => {
  it("reads bold, italic and code", () => {
    expect(parseInline("a **b** *c* `d`")).toEqual([
      text("a "),
      { t: "strong", c: [text("b")] },
      text(" "),
      { t: "em", c: [text("c")] },
      text(" "),
      { t: "code", v: "d" },
    ]);
  });

  it("keeps snake_case and lone stars as text", () => {
    expect(parseInline("tasks_list and 2 * 3 * 4")).toEqual([text("tasks_list and 2 * 3 * 4")]);
  });

  it("shows half-written bold as typed (streaming)", () => {
    expect(parseInline("**bol")).toEqual([text("**bol")]);
  });

  it("links https and bare URLs, without trailing punctuation", () => {
    expect(parseInline("[Open](https://example.com/a)")).toEqual([
      { t: "link", href: "https://example.com/a", c: [text("Open")] },
    ]);
    expect(parseInline("See https://example.com/x.")).toEqual([
      text("See "),
      { t: "link", href: "https://example.com/x", c: [text("https://example.com/x")] },
      text("."),
    ]);
  });

  it("never links javascript: (label stays as text)", () => {
    const out = parseInline("[click](javascript:alert)");
    expect(out).toEqual([text("click")]);
  });
});

describe("parseBlocks", () => {
  it("splits paragraphs and keeps single line breaks", () => {
    expect(parseBlocks("one\ntwo\n\nthree")).toEqual([
      { t: "p", c: [text("one"), { t: "br" }, text("two")] },
      { t: "p", c: [text("three")] },
    ]);
  });

  it("reads headings, rules and code fences (unclosed while streaming)", () => {
    expect(parseBlocks("## Today\n---\n```\nnpm test\n")).toEqual([
      { t: "h", level: 2, c: [text("Today")] },
      { t: "hr" },
      { t: "code", v: "npm test\n" },
    ]);
  });

  it("reads nested and numbered lists with their markers", () => {
    expect(parseBlocks("1. Tasks\n    - Buy milk\n2. Events")).toEqual([
      {
        t: "list",
        items: [
          { depth: 0, marker: "1.", c: [text("Tasks")] },
          { depth: 1, marker: "•", c: [text("Buy milk")] },
          { depth: 0, marker: "2.", c: [text("Events")] },
        ],
      },
    ]);
  });

  it("ends a paragraph where a list starts", () => {
    expect(parseBlocks("Your tasks:\n- A").map((b) => b.t)).toEqual(["p", "list"]);
  });

  it("reads a table", () => {
    expect(parseBlocks("| Task | Due |\n|---|---|\n| A | Fri |")).toEqual([
      { t: "table", head: [[text("Task")], [text("Due")]], rows: [[[text("A")], [text("Fri")]]] },
    ]);
  });
});