import { describe, expect, it } from "vitest";
import { cleanTitle, visibleText } from "./title";

describe("visibleText", () => {
  it("removes invisible and direction-changing characters, but cuts nothing", () => {
    expect(visibleText(" Pay\u202E \u2066me\u2069\nnow\u200B ")).toBe("Pay me now");
    expect(visibleText("a".repeat(500))).toHaveLength(500);
  });

  it("gives an empty text when nothing visible is left", () => {
    for (const raw of ["", " ", "\u200B", "\u200D", "\u3164"]) expect(visibleText(raw)).toBe("");
  });
});

describe("cleanTitle", () => {
  it("keeps a plain name", () => {
    expect(cleanTitle("Thesis plan")).toBe("Thesis plan");
  });

  it("trims, and turns runs of whitespace into one space", () => {
    expect(cleanTitle("  Thesis \n\t plan  ")).toBe("Thesis plan");
  });

  it("refuses a name with nothing visible in it", () => {
    for (const raw of ["", "   ", "\u200B", "\uFEFF \u200B", "\u200D", "\u3164"]) expect(cleanTitle(raw)).toBeNull();
  });

  it("removes invisible characters around and inside visible text", () => {
    expect(cleanTitle("\u200BThe\u200Bsis \u200B plan\uFEFF")).toBe("Thesis plan");
  });

  it("cuts a long name to 100 characters, without a space at the end", () => {
    expect(cleanTitle("a".repeat(150))).toBe("a".repeat(100));
    expect(cleanTitle(`${"a".repeat(99)} bcd`)).toBe("a".repeat(99));
  });

  it("keeps emoji whole", () => {
    const family = "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}"; // one emoji: three people joined by U+200D
    const scotland = "\u{1F3F4}\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}";
    expect(cleanTitle(`Trip ${family} ${scotland} ❤️`)).toBe(`Trip ${family} ${scotland} ❤️`);
    expect(cleanTitle("🎓".repeat(150))).toBe("🎓".repeat(100));
  });
});
