import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "./index";

// Runs our real MCP server in memory (no HTTP, no Next) with a fake fetch, so nothing reaches Google.
// Each test checks two things: what we SENT to Google, and what the tool RETURNED.
let client: Client;
const fetchMock = vi.fn();

/** Makes the fake fetch answer once with this status and JSON body. */
const googleReplies = (status: number, body: unknown = {}) =>
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));

/** What the tool sent: [url, method, parsed body]. */
const sent = () => {
  const [url, init] = fetchMock.mock.calls[0] as [string | URL, RequestInit];
  return [String(url), init.method ?? "GET", init.body ? JSON.parse(String(init.body)) : undefined];
};

beforeEach(async () => {
  vi.stubGlobal("fetch", fetchMock);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createServer({ googleToken: "test-token" }).connect(serverSide);
  client = new Client({ name: "test", version: "0" });
  await client.connect(clientSide);
});

afterEach(async () => {
  await client.close();
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe("our Tasks MCP server", () => {
  it("lists all three tools, and only tasks_list is read-only", async () => {
    const { tools } = await client.listTools();
    const readOnly = Object.fromEntries(tools.map((t) => [t.name, t.annotations?.readOnlyHint]));
    expect(readOnly).toEqual({ tasks_list: true, tasks_create: false, tasks_complete: false });
  });

  it("tasks_create POSTs the task and turns the date into Google's format", async () => {
    googleReplies(200, { id: "t1", title: "Finish README", due: "2026-11-27T00:00:00.000Z", status: "needsAction" });

    const result = await client.callTool({
      name: "tasks_create",
      arguments: { title: "Finish README", due: "2026-11-27" },
    });

    expect(sent()).toEqual([
      "https://tasks.googleapis.com/tasks/v1/lists/@default/tasks",
      "POST",
      { title: "Finish README", due: "2026-11-27T00:00:00.000Z" },
    ]);
    expect(result.structuredContent).toEqual({
      task: { id: "t1", title: "Finish README", due: "2026-11-27", status: "needsAction" },
    });
  });

  it("tasks_create rejects a bad date before calling Google", async () => {
    const result = await client.callTool({ name: "tasks_create", arguments: { title: "X", due: "next friday" } });
    expect(result.isError).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("tasks_complete PATCHes only the status, with the id encoded", async () => {
    googleReplies(200, { id: "a/b", title: "Old", status: "completed" });

    await client.callTool({ name: "tasks_complete", arguments: { taskId: "a/b" } });

    expect(sent()).toEqual([
      "https://tasks.googleapis.com/tasks/v1/lists/@default/tasks/a%2Fb",
      "PATCH",
      { status: "completed" },
    ]);
  });

  it.each([
    [404, "No task with that id"],
    [401, "HTTP 401"], // agent-loop.ts looks for "HTTP 401" to show the reconnect banner
  ])("tasks_complete: Google %i → error %j", async (status, text) => {
    googleReplies(status);
    const result = await client.callTool({ name: "tasks_complete", arguments: { taskId: "t1" } });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain(text);
  });
});