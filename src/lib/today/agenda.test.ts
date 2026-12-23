import { describe, expect, it } from "vitest";
import { addDays, endOfUpcoming, groupTasks } from "./agenda";

const TODAY = "2026-12-23";
const open = (title: string, due?: string) => ({ title, due, status: "needsAction" });
const done = (title: string, due?: string) => ({ title, due, status: "completed" });

/** The groups as titles only, so a failing test is easy to read. */
const titles = (tasks: ReturnType<typeof open>[], today = TODAY) => {
  const { overdue, today: dueToday, upcoming } = groupTasks(tasks, today);
  const names = (list: { title: string }[]) => list.map((t) => t.title);
  return { overdue: names(overdue), today: names(dueToday), upcoming: names(upcoming) };
};

describe("addDays", () => {
  it.each([
    ["2026-12-23", 7, "2026-12-30"],
    ["2026-12-30", 3, "2027-01-02"], // end of a year
    ["2028-02-28", 1, "2028-02-29"], // leap year
  ])("%s + %i days = %s", (date, days, expected) => {
    expect(addDays(date, days)).toBe(expected);
  });
});

describe("endOfUpcoming", () => {
  it("is the end of the 7th day in Manila, so events and tasks cover the same days", () => {
    expect(endOfUpcoming("2026-12-23").toISOString()).toBe("2026-12-30T16:00:00.000Z"); // Dec 31, 00:00 in Manila
  });
});

describe("groupTasks", () => {
  it("no tasks: three empty groups", () => {
    expect(groupTasks([], TODAY)).toEqual({ overdue: [], today: [], upcoming: [] });
  });

  it("puts each task in its group, earliest first", () => {
    const tasks = [
      open("in 3 days", "2026-12-26"),
      open("yesterday", "2026-12-22"),
      open("today", "2026-12-23"),
      open("tomorrow", "2026-12-24"),
      open("last month", "2026-11-30"),
    ];
    expect(titles(tasks)).toEqual({
      overdue: ["last month", "yesterday"],
      today: ["today"],
      upcoming: ["tomorrow", "in 3 days"],
    });
  });

  it("the 7th day is still upcoming, the 8th is not", () => {
    expect(titles([open("day 7", "2026-12-30"), open("day 8", "2026-12-31")]).upcoming).toEqual(["day 7"]);
  });

  it("leaves out completed tasks and tasks without a due date", () => {
    const tasks = [done("done today", TODAY), done("done late", "2026-12-01"), open("undated")];
    expect(titles(tasks)).toEqual({ overdue: [], today: [], upcoming: [] });
  });

  it("reads Google's raw due dates the same way as trimmed ones", () => {
    const tasks = [
      open("late", "2026-12-22T00:00:00.000Z"),
      open("today", "2026-12-23T00:00:00.000Z"),
      open("day 7", "2026-12-30T00:00:00.000Z"),
    ];
    expect(titles(tasks)).toEqual({ overdue: ["late"], today: ["today"], upcoming: ["day 7"] });
  });

  it("works across the end of a month and a year", () => {
    const tasks = [open("Dec 30", "2026-12-30"), open("Dec 31", "2026-12-31"), open("Jan 1", "2027-01-01"), open("Jan 7", "2027-01-07")];
    expect(titles(tasks, "2026-12-31")).toEqual({ overdue: ["Dec 30"], today: ["Dec 31"], upcoming: ["Jan 1", "Jan 7"] });
  });

  it("does not reorder the list it was given", () => {
    const tasks = [open("later", "2026-12-26"), open("sooner", "2026-12-24")];
    groupTasks(tasks, TODAY);
    expect(tasks.map((t) => t.title)).toEqual(["later", "sooner"]);
  });
});
