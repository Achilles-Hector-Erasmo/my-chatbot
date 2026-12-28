import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

/** What a tool call returned: structuredContent, else its text as JSON. Throws when the tool reports an error. */
export function toolOutput(result: CallToolResult): unknown {
  const text = result.content.map((c) => (c.type === "text" ? c.text : "")).join("\n");
  if (result.isError) throw new Error(text || "The tool reported an error."); // MCP: HTTP 200 + isError
  return result.structuredContent ?? parseJson(text);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return { text };
  }
}
