import { describe, expect, it } from "vitest";
import { parseModels, safeThinking } from "./models";

describe("parseModels", () => {
  it("reads the chain in order, with a thinking level per model (default low)", () => {
    expect(parseModels("gemini-3.6-flash:minimal, gemini-3.8-flash ,gemini-4-hydrogen:medium")).toEqual([
      { model: "gemini-3.6-flash", thinking: "minimal" },
      { model: "gemini-3.8-flash", thinking: "low" },
      { model: "gemini-4-hydrogen", thinking: "medium" },
    ]);
  });

  it("ignores spaces, case and empty entries", () => {
    expect(parseModels(" gemini-3.6-flash : HIGH ,, ")).toEqual([{ model: "gemini-3.6-flash", thinking: "high" }]);
  });

  it("never gives a Gemini 4 model 'minimal' (it answers 400)", () => {
    expect(parseModels("gemini-4-hydrogen:minimal")).toEqual([{ model: "gemini-4-hydrogen", thinking: "low" }]);
  });

  it("an unknown level is an error, so the app refuses to start", () => {
    expect(() => parseModels("gemini-3.6-flash:max")).toThrow("thinking must be one of");
  });
});

describe("safeThinking", () => {
  it("only changes 'minimal', and only for Gemini 4", () => {
    expect(safeThinking("gemini-4-argon", "minimal")).toBe("low");
    expect(safeThinking("models/gemini-4-hydrogen", "minimal")).toBe("low");
    expect(safeThinking("gemini-4-hydrogen", "high")).toBe("high");
    expect(safeThinking("gemini-3.6-flash", "minimal")).toBe("minimal");
  });
});
