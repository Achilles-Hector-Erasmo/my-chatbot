import { describe, expect, it } from "vitest";
import { countDue, digestText, todayIn } from "./digest";

const TODAY = "2026-12-16";
const open = (due?: string) => ({ due, status: "needsAction" });
const done = (due?: string) => ({ due, status: "completed" });

describe("todayIn", () => {
  it("uses the date in Manila, not the UTC date", () => {
    expect(todayIn(new Date("2026-12-15T21:00:00Z"))).toBe("2026-12-16"); // 05:00 in Manila, still the 15th in UTC
    expect(todayIn(new Date("2026-12-16T00:00:00Z"))).toBe("2026-12-16"); // 08:00 in Manila: when the cron runs
  });

  it("changes exactly at midnight in Manila, also at the end of a year", () => {
    expect(todayIn(new Date("2026-12-31T15:59:59Z"))).toBe("2026-12-31");
    expect(todayIn(new Date("2026-12-31T16:00:00Z"))).toBe("2027-01-01");
  });

  it("accepts another time zone", () => {
    expect(todayIn(new Date("2026-12-16T00:00:00Z"), "America/New_York")).toBe("2026-12-15");
  });
});

describe("countDue", () => {
  it("counts tasks due today and overdue tasks separately", () => {
    const tasks = [open("2026-12-16"), open("2026-12-16"), open("2026-12-15")];
    expect(countDue(tasks, TODAY)).toEqual({ dueToday: 2, overdue: 1 });
  });

  it("keeps counting an old task until it is done", () => {
    expect(countDue([open("2025-01-31")], TODAY)).toEqual({ dueToday: 0, overdue: 1 });
  });

  it("ignores future tasks, tasks without a due date and completed tasks", () => {
    const tasks = [open("2026-12-17"), open("2027-01-01"), open(), done("2026-12-16"), done("2026-12-01")];
    expect(countDue(tasks, TODAY)).toEqual({ dueToday: 0, overdue: 0 });
  });

  it("reads Google's raw due dates the same way as trimmed ones", () => {
    const tasks = [open("2026-12-16T00:00:00.000Z"), open("2026-12-15T00:00:00.000Z"), open("2026-12-17T00:00:00.000Z")];
    expect(countDue(tasks, TODAY)).toEqual({ dueToday: 1, overdue: 1 });
  });

  it("an empty list counts nothing", () => {
    expect(countDue([], TODAY)).toEqual({ dueToday: 0, overdue: 0 });
  });
});

describe("digestText", () => {
  it.each([
    [3, 1, "3 tasks due today, 1 overdue. Tap to plan your day."],
    [1, 2, "1 task due today, 2 overdue. Tap to plan your day."],
    [1, 0, "1 task due today. Tap to plan your day."],
    [2, 0, "2 tasks due today. Tap to plan your day."],
    [0, 1, "1 task overdue. Tap to plan your day."],
    [0, 2, "2 tasks overdue. Tap to plan your day."],
  ])("%i due today, %i overdue", (dueToday, overdue, text) => {
    expect(digestText({ dueToday, overdue })).toBe(text);
  });

  // With 30 or more tasks the split may be incomplete, so the text gives no exact numbers.
  it.each([
    [20, 9, "20 tasks due today, 9 overdue. Tap to plan your day."],
    [30, 0, "30+ tasks due or overdue. Tap to plan your day."],
    [0, 30, "30+ tasks due or overdue. Tap to plan your day."],
    [20, 10, "30+ tasks due or overdue. Tap to plan your day."],
    [20, 11, "30+ tasks due or overdue. Tap to plan your day."],
  ])("caps at 30 in total: %i due today, %i overdue", (dueToday, overdue, text) => {
    expect(digestText({ dueToday, overdue })).toBe(text);
  });

  it("is null when there is nothing to send", () => {
    expect(digestText({ dueToday: 0, overdue: 0 })).toBeNull();
  });
});
