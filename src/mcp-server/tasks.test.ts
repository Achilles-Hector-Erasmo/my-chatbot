import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "./index";

// Runs our real MCP server in memory (no HTTP, no Next) with a fake fetch, so nothing reaches Google.
// Each test checks two things: what we SENT to Google, and what the tool RETURNED.
let client: Client;
const fetchMock = vi.fn();

/** Makes the fake fetch answer once with this status and JSON body (204 = no body, as Google answers a DELETE). */
const googleReplies = (status: number, body: unknown = {}) =>
  fetchMock.mockResolvedValueOnce(new Response(status === 204 ? null : JSON.stringify(body), { status }));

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
  it("lists all its tools, and only the ones that change nothing are read-only", async () => {
    const { tools } = await client.listTools();
    const readOnly = Object.fromEntries(tools.map((t) => [t.name, t.annotations?.readOnlyHint]));
    expect(readOnly).toEqual({
      tasks_list: true,
      tasks_get: true,
      tasks_same_name: true,
      tasks_create: false,
      tasks_complete: false,
      tasks_update: false,
      tasks_delete: false,
    });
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

  it("tasks_update PATCHes only the given fields", async () => {
    googleReplies(200, { id: "t1", title: "Finish README", due: "2026-12-30T00:00:00.000Z", status: "needsAction" });

    const result = await client.callTool({ name: "tasks_update", arguments: { taskId: "t1", due: "2026-12-30" } });

    expect(sent()).toEqual([
      "https://tasks.googleapis.com/tasks/v1/lists/@default/tasks/t1",
      "PATCH",
      { due: "2026-12-30T00:00:00.000Z" }, // no title and no notes: Google keeps the old ones
    ]);
    expect(result.structuredContent).toEqual({
      task: { id: "t1", title: "Finish README", due: "2026-12-30", status: "needsAction" },
    });
  });

  it.each([
    ["renames a task", { title: "New name" }],
    ["can empty the notes", { notes: "" }],
  ])("tasks_update %s", async (_, fields) => {
    googleReplies(200, { id: "t1", title: "New name", status: "needsAction" });
    await client.callTool({ name: "tasks_update", arguments: { taskId: "t1", ...fields } });
    expect(sent()[2]).toEqual(fields);
  });

  it.each([
    ["nothing to change", {}],
    ["a bad date", { due: "next friday" }],
    ["an empty title", { title: "" }],
  ])("tasks_update refuses %s before calling Google", async (_, fields) => {
    const result = await client.callTool({ name: "tasks_update", arguments: { taskId: "t1", ...fields } });
    expect(result.isError).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("tasks_delete DELETEs one task, with the id encoded", async () => {
    googleReplies(204);

    const result = await client.callTool({ name: "tasks_delete", arguments: { taskId: "a/../b" } });

    expect(sent()).toEqual(["https://tasks.googleapis.com/tasks/v1/lists/@default/tasks/a%2F..%2Fb", "DELETE", undefined]);
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({ deleted: "a/../b" });
  });

  it("tasks_get reads one task", async () => {
    googleReplies(200, { id: "t1", title: "Finish README", due: "2026-11-27T00:00:00.000Z", status: "needsAction" });

    const result = await client.callTool({ name: "tasks_get", arguments: { taskId: "t1" } });

    expect(sent()).toEqual(["https://tasks.googleapis.com/tasks/v1/lists/@default/tasks/t1", "GET", undefined]);
    expect(result.structuredContent).toEqual({
      task: { id: "t1", title: "Finish README", due: "2026-11-27", status: "needsAction" },
    });
  });

  it("tasks_get treats a task marked as deleted as missing", async () => {
    googleReplies(200, { id: "t1", title: "Old", status: "needsAction", deleted: true });
    const result = await client.callTool({ name: "tasks_get", arguments: { taskId: "t1" } });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain("No task with that id");
  });

  it("tasks_same_name counts over every page, and returns no task names", async () => {
    googleReplies(200, { items: [{ id: "t1", title: "Other", status: "needsAction" }], nextPageToken: "p2" });
    googleReplies(200, { items: [{ id: "t2", title: "finish  readme", due: "2026-12-30T00:00:00.000Z", status: "needsAction" }] });

    const result = await client.callTool({ name: "tasks_same_name", arguments: { title: "Finish README" } });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.structuredContent).toEqual({ count: 1, due: "2026-12-30" });
    expect(result.content).toEqual([{ type: "text", text: '{"count":1,"due":"2026-12-30"}' }]);
  });

  it("tasks_same_name fails when a page fails: half a list could miss the task", async () => {
    googleReplies(200, { items: [{ id: "t1", title: "Finish README", status: "needsAction" }], nextPageToken: "p2" });
    googleReplies(503);
    const result = await client.callTool({ name: "tasks_same_name", arguments: { title: "Finish README" } });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain("HTTP 503");
  });

  describe.each([
    ["tasks_complete", {}],
    ["tasks_update", { title: "New" }],
    ["tasks_delete", {}],
    ["tasks_get", {}],
  ])("%s", (name, fields) => {
    it.each([
      [404, "No task with that id"],
      [401, "HTTP 401"], // agent-loop.ts looks for "HTTP 401" to show the reconnect banner
    ])("Google %i → error %j", async (status, text) => {
      googleReplies(status);
      const result = await client.callTool({ name, arguments: { taskId: "t1", ...fields } });
      expect(result.isError).toBe(true);
      expect(JSON.stringify(result.content)).toContain(text);
    });

    it.each([".", ".."])("refuses the id %j before calling Google: it would point at the whole list", async (taskId) => {
      const result = await client.callTool({ name, arguments: { taskId, ...fields } });
      expect(result.isError).toBe(true);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
});
