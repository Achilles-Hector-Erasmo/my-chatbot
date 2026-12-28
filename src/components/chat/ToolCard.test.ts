import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ToolDisplay } from "@/lib/stream/types";
import { ToolCard, type ToolItem } from "./ToolCard";

const milk: ToolDisplay = { kind: "target", item: "task", title: "Buy milk", when: "2026-12-30" };
const html = (item: Omit<ToolItem, "id">) => renderToStaticMarkup(createElement(ToolCard, { id: "c1", busy: false, onDecide: () => {}, ...item }));
/** The visible words only: no tags, no attributes. */
const words = (markup: string) => markup.replace(/<[^>]*>/g, " ").replaceAll("&quot;", '"').replace(/\s+/g, " ").trim();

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
