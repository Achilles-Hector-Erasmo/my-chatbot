import { describe, expect, it } from "vitest";
import { countSameName } from "./same-name";

const tasks = (...titles: string[]) => titles.map((title) => ({ title }));

describe("countSameName", () => {
  it.each([
    ["the same name", "Math homework", "Math homework"],
    ["capitals", "MATH Homework", "math homework"],
    ["extra spaces and line breaks", "  Math \n homework ", "Math homework"],
    ["invisible characters", "Math\u200B home\u202Ework", "Math homework"],
    ["é stored as one character or as two", "Re\u0301sume\u0301", "R\u00E9sum\u00E9"],
  ])("counts as the same: %s", (_what, open, wanted) => {
    expect(countSameName(tasks(open), wanted).count).toBe(1);
    expect(countSameName(tasks(wanted), open).count).toBe(1);
  });

  it.each([
    ["a longer name", "Math homework 2", "Math homework"],
    ["other punctuation", "Math homework!", "Math homework"],
    ["another accent", "Resume", "R\u00E9sum\u00E9"],
    ["long names that differ after 100 characters", `${"x".repeat(150)}1`, `${"x".repeat(150)}2`],
  ])("counts as different: %s", (_what, open, wanted) => {
    expect(countSameName(tasks(open), wanted)).toEqual({ count: 0 });
  });

  it("matches nothing for a name that shows nothing", () => {
    for (const blank of ["", "  ", "\u200B"]) expect(countSameName(tasks("", " ", "\u200B"), blank)).toEqual({ count: 0 });
  });

  it("gives the number of tasks and the earliest due date", () => {
    const open = [
      { title: "Essay" },
      { title: "essay", due: "2027-01-05" },
      { title: "Essay", due: "2026-12-30" },
      { title: "Other", due: "2026-01-01" },
    ];
    expect(countSameName(open, "Essay")).toEqual({ count: 3, due: "2026-12-30" });
    expect(countSameName(tasks("Essay", "Essay"), "Essay")).toEqual({ count: 2 });
    expect(countSameName([], "Essay")).toEqual({ count: 0 });
  });
});
