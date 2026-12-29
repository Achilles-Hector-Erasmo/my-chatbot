import { describe, expect, it } from "vitest";
import { duplicateWarning, formatWhen, targetWhen } from "./format";

// Intl puts a special narrow space before "AM"/"PM". Turn every kind of space into a normal one before comparing.
const show = (value: string) => formatWhen(value).replace(/\s/g, " ");

describe("formatWhen", () => {
  it("shows a date-only value without a time", () => {
    expect(show("2026-11-27")).toBe("Fri, Nov 27");
  });

  it("shows a local time (no offset) exactly as written", () => {
    expect(show("2026-11-26T09:00:00")).toBe("Thu, Nov 26, 9:00 AM");
  });

  it("converts a UTC time to Manila time", () => {
    expect(show("2026-11-25T01:30:00Z")).toBe("Wed, Nov 25, 9:30 AM");
  });

  it("converts a time with an offset to Manila time", () => {
    expect(show("2026-11-26T09:00:00-05:00")).toBe("Thu, Nov 26, 10:00 PM");
  });

  it("returns text it can't read unchanged", () => {
    expect(formatWhen("next Friday")).toBe("next Friday");
  });
});

describe("formatWhen with the year", () => {
  it("adds it to a date and to a time", () => {
    expect(formatWhen("2027-01-01", true)).toBe("Fri, Jan 1, 2027");
    expect(formatWhen("2026-12-29T14:00:00+08:00", true).replace(/\s/g, " ")).toBe("Tue, Dec 29, 2026, 2:00 PM");
  });
});

describe("duplicateWarning", () => {
  it("gives the date of one task, and the number and earliest date of several", () => {
    const warn = (count: number, due?: string) => duplicateWarning({ kind: "duplicate", count, due });
    expect(warn(1, "2026-12-30")).toBe("You already have an open task with this name (due Wed, Dec 30, 2026).");
    expect(warn(1)).toBe("You already have an open task with this name.");
    expect(warn(3, "2026-12-30")).toBe("You already have 3 open tasks with this name (earliest due Wed, Dec 30, 2026).");
    expect(warn(2)).toBe("You already have 2 open tasks with this name.");
  });
});

describe("targetWhen", () => {
  it("says what the date means", () => {
    const task = { kind: "target", item: "task", title: "A" } as const;
    const event = { kind: "target", item: "event", title: "A" } as const;
    expect(targetWhen({ ...task, when: "2026-12-30" })).toBe("due Wed, Dec 30, 2026");
    expect(targetWhen({ ...event, when: "2026-12-30" })).toBe("Wed, Dec 30, 2026");
    expect(targetWhen({ ...event, when: "2026-09-07", series: true })).toBe("first on Mon, Sep 7, 2026");
    expect(targetWhen(task)).toBe("");
  });
});