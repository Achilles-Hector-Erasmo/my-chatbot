import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "@/mcp-server";
import { listOpenTasks, listTasks } from "./tasks";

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

describe("listOpenTasks", () => {
  const page = (from: number, count: number, nextPageToken?: string) => ({
    items: Array.from({ length: count }, (_, i) => ({ id: `t${from + i}`, title: `Task ${from + i}`, status: "needsAction" })),
    nextPageToken,
  });

  it("reads every page, with the user's token and one time limit for all of them", async () => {
    const urls: string[] = [];
    for (const body of [page(0, 100, "p2"), page(100, 100, "p3"), page(200, 5)]) {
      fetchMock.mockImplementationOnce(async (url: URL) => {
        urls.push(url.search);
        return new Response(JSON.stringify(body));
      });
    }
    const tasks = await listOpenTasks("test-token");

    expect(tasks).toHaveLength(205);
    expect(tasks[204]).toMatchObject({ id: "t204", title: "Task 204" });
    const open = "?maxResults=100&showCompleted=false";
    expect(urls).toEqual([open, `${open}&pageToken=p2`, `${open}&pageToken=p3`]);
    const inits = fetchMock.mock.calls.map(([, init]) => init as RequestInit);
    expect(inits[0].headers).toMatchObject({ Authorization: "Bearer test-token" });
    expect(new Set(inits.map((i) => i.signal)).size).toBe(1);
  });

  it("a task on two pages is listed once, as last seen", async () => {
    googleReplies(200, { items: [{ id: "a", title: "Old", status: "needsAction" }], nextPageToken: "p2" });
    googleReplies(200, { items: [{ id: "a", title: "New", status: "needsAction" }] });
    expect(await listOpenTasks("t")).toMatchObject([{ id: "a", title: "New" }]);
  });

  it("no open tasks → an empty list", async () => {
    googleReplies(200, { kind: "tasks#tasks" });
    expect(await listOpenTasks("t")).toEqual([]);
  });

  it.each([401, 500])("page 2 fails with %i → an error, never half a list", async (status) => {
    googleReplies(200, page(0, 100, "p2"));
    googleReplies(status);
    await expect(listOpenTasks("t")).rejects.toThrow(`Google Tasks returned HTTP ${status}.`);
  });

  it("the connection drops on page 2 → an error, never half a list", async () => {
    googleReplies(200, page(0, 100, "p2"));
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(listOpenTasks("t")).rejects.toThrow("fetch failed");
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
