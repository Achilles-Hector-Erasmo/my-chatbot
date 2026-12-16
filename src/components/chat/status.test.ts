import { describe, expect, it } from "vitest";
import { outcomeText, statusText } from "./status";

describe("statusText", () => {
  it("names each phase", () => {
    expect(statusText({ kind: "sending" }, false)).toBe("Sending…");
    expect(statusText({ kind: "thinking" }, false)).toBe("Thinking…");
    expect(statusText({ kind: "running", label: "Tasks" }, false)).toBe("Running: Tasks…");
    expect(statusText({ kind: "writing" }, false)).toBe("Writing…");
  });

  it("adds 'still working' when a phase takes over 10 s", () => {
    expect(statusText({ kind: "thinking" }, true)).toBe("Thinking… Still working, hang on.");
    expect(statusText({ kind: "running", label: "Tasks" }, true)).toBe("Running: Tasks… Still working, hang on.");
  });

  it("never says 'still working' while text is arriving", () => {
    expect(statusText({ kind: "writing" }, true)).toBe("Writing…");
  });
});

describe("outcomeText", () => {
  it("says how the reply ended", () => {
    expect(outcomeText("complete")).toBe("Reply ready.");
    expect(outcomeText("awaiting_approval")).toBe("Waiting for your approval.");
    expect(outcomeText("interrupted")).toBe("Reply stopped.");
  });
});