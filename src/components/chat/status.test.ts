import { describe, expect, it } from "vitest";
import { INTERRUPTED } from "./labels";
import {
  CUT_OFF,
  CUT_OFF_ACTED,
  CUT_OFF_NO_RETRY,
  cutOffText,
  endWithoutDone,
  errorText,
  isAction,
  mayHaveActed,
  outcomeText,
  statusText,
} from "./status";

describe("endWithoutDone", () => {
  it("calls a reply cut off when the stream began and nobody pressed Stop", () => {
    expect(endWithoutDone(true, false)).toEqual({ status: "cut_off", toolError: INTERRUPTED });
  });

  it("calls it stopped when the user pressed Stop, before or during the stream", () => {
    expect(endWithoutDone(true, true)).toEqual({ status: "interrupted", toolError: "Stopped." });
    expect(endWithoutDone(false, true)).toEqual({ status: "interrupted", toolError: "Stopped." });
  });

  it("doesn't call it cut off when the server never answered (that shows the request's own error)", () => {
    expect(endWithoutDone(false, false).status).toBe("interrupted");
  });
});

describe("isAction", () => {
  it("is false for tools that only read", () => {
    expect(isAction("tasks_list")).toBe(false);
    expect(isAction("list_events")).toBe(false);
  });

  it("is true for tools that change something, and for unknown tools", () => {
    for (const tool of ["tasks_create", "create_draft", "create_event", "discord_post", "made_up"]) expect(isAction(tool)).toBe(true);
    for (const tool of ["update_event", "delete_event", "respond_to_event", "tasks_update", "tasks_delete"]) expect(isAction(tool)).toBe(true);
  });
});

describe("mayHaveActed", () => {
  const call = (status: string, error?: string, tool = "tasks_create") => ({ tool, status, error });

  it("is true for an action that ran, still runs, or may have run", () => {
    for (const c of [call("succeeded"), call("running"), call("failed", INTERRUPTED), call("failed", "Stopped."), call("failed", "HTTP 500")]) {
      expect(mayHaveActed([call("succeeded", undefined, "tasks_list"), c])).toBe(true);
    }
  });

  it("is false for an action that never started, and for tools that only read", () => {
    const calls = [call("pending_approval"), call("failed", "Rejected."), call("failed", "Skipped: a new message was sent.")];
    expect(mayHaveActed([...calls, call("succeeded", undefined, "list_events")])).toBe(false);
    expect(mayHaveActed([])).toBe(false);
  });
});

describe("cutOffText", () => {
  it("asks to try again when nothing may have changed", () => {
    expect(cutOffText(true, false)).toBe(CUT_OFF);
  });

  it("warns before Retry when an action started", () => {
    expect(cutOffText(true, true)).toBe(CUT_OFF_ACTED);
  });

  it("asks to reload instead when there is no Retry button", () => {
    expect(cutOffText(false, false)).toBe(CUT_OFF_NO_RETRY);
    expect(cutOffText(false, true)).toBe(CUT_OFF_NO_RETRY);
    expect(CUT_OFF_NO_RETRY).not.toMatch(/try again/i);
  });
});

describe("errorText", () => {
  it("adds the warning only when an action started", () => {
    expect(errorText("Gemini is busy.", false)).toBe("Gemini is busy.");
    expect(errorText("Gemini is busy.", true)).toBe("Gemini is busy. Some actions may already have run. Check them before retrying.");
  });
});

describe("statusText", () => {
  it("names each phase", () => {
    expect(statusText({ kind: "sending" }, false)).toBe("Sending…");
    expect(statusText({ kind: "thinking" }, false)).toBe("Thinking…");
    expect(statusText({ kind: "running", label: "Tasks" }, false)).toBe("Running: Tasks…");
    expect(statusText({ kind: "writing" }, false)).toBe("Writing…");
    expect(statusText({ kind: "stopping" }, false)).toBe("Stopping…");
  });

  it("adds 'still working' when a phase takes over 10 s", () => {
    expect(statusText({ kind: "thinking" }, true)).toBe("Thinking… Still working, hang on.");
    expect(statusText({ kind: "running", label: "Tasks" }, true)).toBe("Running: Tasks… Still working, hang on.");
  });

  it("says that Gemini is busy, without a second 'still working'", () => {
    expect(statusText({ kind: "waiting" }, false)).toBe("Gemini is busy. Still trying…");
    expect(statusText({ kind: "waiting" }, true)).toBe("Gemini is busy. Still trying…");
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
    expect(outcomeText("cut_off")).toBe("Reply cut off.");
  });
});