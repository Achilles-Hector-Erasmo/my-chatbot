import { describe, expect, it } from "vitest";
import { ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js";
import { describeToolError, NO_GOOGLE, NOT_ALLOWED, NOT_LOADED, TIMED_OUT, whyUnavailable } from "./tool-errors";

describe("whyUnavailable", () => {
  it("names a missing Google connection first", () => {
    expect(whyUnavailable({ connected: false, allowed: true })).toBe(NO_GOOGLE);
    expect(whyUnavailable({ connected: false, allowed: false })).toBe(NO_GOOGLE);
  });

  it("refuses tools that aren't on the allowlist", () => {
    expect(whyUnavailable({ connected: true, allowed: false })).toBe(NOT_ALLOWED);
  });

  it("asks to try again when an allowed tool's server didn't answer", () => {
    expect(whyUnavailable({ connected: true, allowed: true })).toBe(NOT_LOADED);
  });

  it("never says 'Unknown tool'", () => {
    for (const connected of [true, false])
      for (const allowed of [true, false]) expect(whyUnavailable({ connected, allowed })).not.toMatch(/unknown tool/i);
  });
});

describe("describeToolError", () => {
  it("turns the SDK's timeout into plain words", () => {
    expect(describeToolError(new McpError(ErrorCode.RequestTimeout, "Request timed out"))).toBe(TIMED_OUT);
  });

  it("keeps other errors' own message", () => {
    expect(describeToolError(new Error("HTTP 500"))).toBe("HTTP 500");
    expect(describeToolError(new McpError(ErrorCode.InternalError, "boom"))).toMatch(/boom/);
    expect(describeToolError("plain text")).toBe("plain text");
  });

  it("cuts very long messages to 500 characters", () => {
    expect(describeToolError(new Error("x".repeat(600)))).toHaveLength(500);
  });

  it("handles values that aren't errors", () => {
    expect(describeToolError(null)).toBe("null");
    expect(describeToolError(undefined)).toBe("undefined");
  });
});
