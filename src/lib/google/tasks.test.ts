import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "@/mcp-server";
import { listTasks } from "./tasks";

// Mostly reads tasks through the tasks_list tool with a fake fetch, so one test covers the reader and what Gemini gets from it.
let client: Client;
const fetchMock = vi.fn();

const googleReplies = (status: number, body: unknown = {}) =>
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));

const listWith = (args: Record<string, unknown> = {}) => client.callTool({ name: "tasks_list", arguments: args });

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

describe("tasks_list", () => {
  it.each([
    [{}, "false"],
    [{ showCompleted: true }, "true"],
  ])("%j asks Google for the default list with the user's token", async (args, completed) => {
    googleReplies(200, { items: [] });
    await listWith(args);

    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(url.origin + url.pathname).toBe("https://tasks.googleapis.com/tasks/v1/lists/@default/tasks");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      maxResults: "50",
      showCompleted: completed,
      showHidden: completed,
    });
    expect(init.method ?? "GET").toBe("GET");
    expect(init.headers).toMatchObject({ Authorization: "Bearer test-token" });
  });

  it("keeps only the fields we use, with the due date as YYYY-MM-DD", async () => {
    googleReplies(200, {
      items: [
        { id: "t1", title: "Essay", notes: "2 pages", due: "2026-12-24T00:00:00.000Z", status: "needsAction", etag: "x" },
        { id: "t2", title: "", status: "needsAction" },
      ],
    });
    expect((await listWith()).structuredContent).toEqual({
      tasks: [
        { id: "t1", title: "Essay", notes: "2 pages", due: "2026-12-24", status: "needsAction" },
        { id: "t2", title: "(untitled)", status: "needsAction" },
      ],
    });
  });

  it("an empty list has no items field at Google", async () => {
    googleReplies(200, { kind: "tasks#tasks" });
    expect((await listWith()).structuredContent).toEqual({ tasks: [] });
  });

  it.each([401, 500])("Google %i → an error that names the status", async (status) => {
    googleReplies(status);
    // agent-loop.ts looks for "HTTP 401" to show the reconnect message
    expect(await listWith()).toMatchObject({
      isError: true,
      content: [{ type: "text", text: `Google Tasks returned HTTP ${status}.` }],
    });
  });
});

describe("listTasks for the home screen", () => {
  it("can ask for up to 100 tasks with a latest due date", async () => {
    googleReplies(200, { items: [] });
    await listTasks("test-token", { limit: 100, dueMax: "2026-12-31" });

    const [url] = fetchMock.mock.calls[0] as [URL];
    expect(Object.fromEntries(url.searchParams)).toEqual({
      maxResults: "100",
      dueMax: "2026-12-31T00:00:00.000Z",
      showCompleted: "false",
      showHidden: "false",
    });
  });
});
