import { describe, expect, it } from "vitest";
import { formatWhen } from "./format";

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