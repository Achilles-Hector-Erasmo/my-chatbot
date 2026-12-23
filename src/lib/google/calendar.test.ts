import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listEvents } from "./calendar";

const fetchMock = vi.fn();
const googleReplies = (status: number, body: unknown = {}) =>
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));

const FROM = new Date("2026-12-23T07:00:00Z");
const TO = new Date("2026-12-30T16:00:00Z");

beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe("listEvents", () => {
  it("asks for single events in the given window, earliest first, with the user's token", async () => {
    googleReplies(200, { items: [] });
    await listEvents("test-token", FROM, TO);

    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(url.origin + url.pathname).toBe("https://www.googleapis.com/calendar/v3/calendars/primary/events");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      timeMin: "2026-12-23T07:00:00.000Z",
      timeMax: "2026-12-30T16:00:00.000Z",
      singleEvents: "true",
      orderBy: "startTime",
      maxResults: "20",
    });
    expect(init.headers).toEqual({ Authorization: "Bearer test-token" });
  });

  it("maps timed and all-day events to the shape the event cards use", async () => {
    googleReplies(200, {
      items: [
        {
          summary: "Thesis defense",
          start: { dateTime: "2026-12-24T09:00:00+08:00" },
          end: { dateTime: "2026-12-24T10:00:00+08:00" },
          location: "Room 5",
          htmlLink: "https://www.google.com/calendar/event?eid=1",
        },
        { start: { date: "2026-12-25" }, end: { date: "2026-12-26" } },
      ],
    });
    expect(await listEvents("t", FROM, TO)).toEqual([
      {
        title: "Thesis defense",
        start: "2026-12-24T09:00:00+08:00",
        end: "2026-12-24T10:00:00+08:00",
        location: "Room 5",
        link: "https://www.google.com/calendar/event?eid=1",
      },
      { title: "(no title)", start: "2026-12-25", end: "2026-12-26" },
    ]);
  });

  it("an answer without items is an empty list", async () => {
    googleReplies(200);
    expect(await listEvents("t", FROM, TO)).toEqual([]);
  });

  it("Google refuses → an error that names the status", async () => {
    googleReplies(401);
    await expect(listEvents("t", FROM, TO)).rejects.toThrow("Google Calendar returned HTTP 401.");
  });
});
