import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ToolDisplay } from "@/lib/stream/types";
import { ToolCard, type ToolItem } from "./ToolCard";

const milk: ToolDisplay = { kind: "target", item: "task", title: "Buy milk", when: "2026-12-30" };
const html = (item: Omit<ToolItem, "id">) => renderToStaticMarkup(createElement(ToolCard, { id: "c1", busy: false, onDecide: () => {}, ...item }));
/** The visible words only: no tags, no attributes. */
const words = (markup: string) => markup.replace(/<[^>]*>/g, " ").replaceAll("&quot;", '"').replace(/\s+/g, " ").trim();

describe("ToolCard and a new task whose name already exists", () => {
  const display: ToolDisplay = { kind: "duplicate", count: 1, due: "2026-12-30" };
  const warning = "You already have an open task with this name (due Wed, Dec 30, 2026).";
  const waiting = {
    tool: "tasks_create", status: "pending_approval", approval: { risk: "low", summary: 'Create the task "Buy milk"', input: { title: "Buy milk" } },
  } as const;

  it("warns while the call waits, with both buttons still usable", () => {
    const card = html({ ...waiting, display });
    expect(words(card)).toContain(`Create the task "Buy milk" ⚠ ${warning}`);
    expect(card.match(/<button/g)).toHaveLength(2);
    expect(card).not.toContain('disabled=""');
    const id = card.match(/aria-describedby="([^"]+)"/)?.[1];
    expect(id && card.includes(`<p id="${id}"`)).toBe(true); // a screen reader reads the warning with the card
  });

  it("doesn't warn without a match", () => {
    const card = html({ ...waiting, display: null });
    expect(card).not.toContain("⚠");
    expect(card).not.toContain("aria-describedby");
  });

  it.each([
    ["cancelled", { status: "failed", error: "Rejected." }],
    ["failed", { status: "failed", error: "Google Tasks returned HTTP 500." }],
    ["running", { status: "running" }],
    ["done, without a result card", { status: "succeeded" }],
  ] as const)("shows only the status line once it is %s", (_name, call) => {
    expect(html({ tool: "tasks_create", ...call, display })).toBe(html({ tool: "tasks_create", ...call, display: null }));
  });
});

describe("ToolCard and the item a call changes", () => {
  it("names the item of a cancelled call", () => {
    const card = html({ tool: "tasks_complete", status: "failed", error: "Rejected.", display: milk });
    expect(words(card)).toBe("– Complete task: cancelled Buy milk · due Wed, Dec 30, 2026");
  });

  it("names the item of a delete that succeeded", () => {
    const card = html({ tool: "tasks_delete", status: "succeeded", display: milk });
    expect(words(card)).toBe("✓ Delete task Buy milk · due Wed, Dec 30, 2026");
  });

  it("shows only the header line when the lookup had failed, exactly as without an item", () => {
    const call = { tool: "tasks_complete", status: "failed", error: "Rejected." } as const;
    const card = html({ ...call, display: { kind: "target", item: "task", title: null } });
    expect(words(card)).toBe("– Complete task: cancelled");
    expect(card).toBe(html({ ...call, display: null })); // no empty box
  });

  it("names the item once while the call waits for approval", () => {
    const summary = 'Mark "Buy milk" (due Wed, Dec 30, 2026) as completed';
    const card = words(
      html({ tool: "tasks_complete", status: "pending_approval", display: milk, approval: { risk: "low", summary, input: { taskId: "t1" } } }),
    );
    expect(card).toContain(summary);
    expect(card.split("Buy milk")).toHaveLength(2); // = one mention
    expect(card).toContain("Approve");
  });
});
