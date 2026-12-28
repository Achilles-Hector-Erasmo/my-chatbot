import { describe, expect, it } from "vitest";
import type { ToolDisplay } from "../stream/types";
import { summarizeCall, toDisplay } from "./display";

// Tool output comes from outside (Google preview APIs, and emails anyone can send), so treat it as untrusted.
describe("toDisplay", () => {
  it("keeps https links and drops anything else", () => {
    const display = toDisplay("list_events", {
      events: [
        { summary: "Safe", htmlLink: "https://calendar.google.com/event?eid=1" },
        { summary: "Evil", htmlLink: "javascript:alert(1)" },
      ],
    });
    expect(display).toMatchObject({
      kind: "events",
      items: [{ link: "https://calendar.google.com/event?eid=1" }, { link: undefined }],
    });
  });

  it("does not crash on missing or empty output", () => {
    expect(toDisplay("list_events", null)).toEqual({ kind: "events", items: [] });
    expect(toDisplay("search_threads", {})).toEqual({ kind: "emails", items: [] });
    expect(toDisplay("tasks_list", undefined)).toEqual({ kind: "tasks", items: [] });
  });

  it("fills in missing titles and subjects", () => {
    expect(toDisplay("list_events", { events: [{}] })).toMatchObject({ items: [{ title: "(no title)", start: "" }] });
    expect(toDisplay("get_message", { sender: "a@example.com" })).toMatchObject({ subject: "(no subject)", body: "" });
  });

  it("shows the newest message of each email thread", () => {
    const display = toDisplay("search_threads", {
      threads: [{ messages: [{ subject: "Old" }, { subject: "New", sender: "ann@example.com" }] }],
    });
    expect(display).toMatchObject({ kind: "emails", items: [{ subject: "New", from: "ann@example.com" }] });
  });

  it("cuts very long email bodies", () => {
    const display = toDisplay("get_message", { plaintextBody: "x".repeat(5000) });
    expect(display?.kind === "email" && display.body.length).toBe(2000);
  });

  it("shows a created or completed task with the tasks card", () => {
    const task = { id: "t1", title: "Finish README", due: "2026-11-27", status: "needsAction" };
    expect(toDisplay("tasks_create", { task })).toEqual({ kind: "tasks", items: [task] });
    expect(toDisplay("tasks_complete", {})).toBeNull(); // no task in the output: status line only
  });

  it("shows a created event with the events card, and a draft with its own card", () => {
    const created = { summary: "Focus time", start: { dateTime: "2026-12-02T14:00:00+08:00" }, htmlLink: "javascript:alert(1)" };
    expect(toDisplay("create_event", created)).toMatchObject({ kind: "events", items: [{ title: "Focus time", link: undefined }] });

    const draft = { toRecipients: ["ann@example.com"], subject: "Invoice", viewUrl: "https://mail.google.com/mail/#drafts/d1" };
    expect(toDisplay("create_draft", draft)).toEqual({
      kind: "draft-created",
      to: ["ann@example.com"],
      subject: "Invoice",
      link: "https://mail.google.com/mail/#drafts/d1",
    });
    expect(toDisplay("create_draft", {})).toEqual({ kind: "draft-created", to: [], subject: "(no subject)", link: undefined });
  });

  it("shows a Discord post with its own card", () => {
    const posted = { channel: "team-updates", messageId: "m1", timestamp: "2026-12-01T07:20:00.000000+00:00" };
    expect(toDisplay("discord_post", posted)).toEqual({ kind: "discord-posted", ...posted });
  });

  it("returns no card for tools without one", () => {
    expect(toDisplay("list_calendars", { calendars: [] })).toBeNull();
    expect(toDisplay("delete_event", {})).toBeNull();
  });

  it("shows a changed or answered event and a changed task in their usual cards", () => {
    const moved = { id: "e1", summary: "Test S3", start: { dateTime: "2026-12-29T16:00:00+08:00" } };
    for (const tool of ["update_event", "respond_to_event"]) {
      expect(toDisplay(tool, moved)).toMatchObject({ kind: "events", items: [{ title: "Test S3", start: "2026-12-29T16:00:00+08:00" }] });
      // No event in the output: null, so the card keeps the item found before the approval.
      for (const output of [null, {}, { text: "OK" }, { summary: "No id" }]) expect(toDisplay(tool, output)).toBeNull();
    }
    const task = { id: "t1", title: "Test S3b", due: "2026-12-30", status: "needsAction" };
    expect(toDisplay("tasks_update", { task })).toEqual({ kind: "tasks", items: [task] });
    expect(toDisplay("tasks_update", {})).toBeNull();
  });

  it("never shows a deleted item as if it were alive", () => {
    expect(toDisplay("delete_event", { id: "e1", summary: "Test S3", start: { date: "2026-12-29" } })).toBeNull();
    expect(toDisplay("tasks_delete", { deleted: "t1", task: { id: "t1", title: "Test S3", status: "needsAction" } })).toBeNull();
  });
});

// The text on an approval card. Gemini wrote the input, so expect anything.
describe("summarizeCall", () => {
  it.each([
    ["tasks_create", { title: "Finish README", due: "2026-11-27" }, 'Create the task "Finish README", due 2026-11-27'],
    ["tasks_create", { title: "Call mom" }, 'Create the task "Call mom"'],
    ["tasks_create", { title: 42 }, 'Create the task ""'], // wrong type: shown empty, not crashed
    ["tasks_complete", { taskId: "abc" }, "Mark a task as completed"],
    ["some_new_tool", {}, "Run some_new_tool"],
    [
      "create_event",
      { summary: "Focus time", startTime: "2026-12-02T14:00:00", endTime: "2026-12-02T15:00:00" },
      'Create the event "Focus time", 2026-12-02 14:00 to 2026-12-02 15:00',
    ],
    [
      "create_event",
      { summary: "Sync", startTime: "2026-12-02T09:00:00", endTime: "2026-12-02T09:30:00", attendees: [{ email: "ann@example.com" }] },
      'Create the event "Sync", 2026-12-02 09:00 to 2026-12-02 09:30, and invite ann@example.com',
    ],
    [
      "create_event",
      {
        summary: "All hands",
        startTime: "2026-12-03",
        endTime: "2026-12-04",
        attendeeEmails: ["a@example.com", "b@example.com", "c@example.com", "d@example.com"],
      },
      'Create the event "All hands", 2026-12-03 to 2026-12-04, and invite a@example.com, b@example.com, c@example.com and 1 more',
    ],
    ["create_draft", { to: ["ann@example.com"], subject: "Invoice" }, 'Create a Gmail draft to ann@example.com: "Invoice" (not sent)'],
    ["create_draft", { body: "Hi" }, 'Create a Gmail draft: "(no subject)" (not sent)'],
    ["discord_post", { channel: "team-updates", text: "Demo at 3pm" }, 'Post in #team-updates on Discord: "Demo at 3pm"'],
  ])("%s %j → %s", (tool, input, expected) => {
    expect(summarizeCall(tool, input)).toBe(expected);
  });

  // Edits of an existing item: the third value is what the lookup found.
  const target = (item: "event" | "task", title: string | null, when?: string, series?: boolean): ToolDisplay => ({ kind: "target", item, title, when, series });
  const event = target("event", "Test S3", "2026-12-29T14:00:00+08:00");
  const series = target("event", "Math class", "2026-09-07T09:00:00+08:00", true);
  const sync = target("event", "Team sync", "2026-12-30T10:00:00+08:00");
  const task = target("task", "Test S3", "2026-12-30");
  const lostEvent = target("event", null);
  const lostTask = target("task", null);
  const LOST = `It couldn't be looked up, so check the id under "Exact details".`;
  // Intl puts a special narrow space before "AM"/"PM".
  const show = (...args: Parameters<typeof summarizeCall>) => summarizeCall(...args).replace(/\s/g, " ");

  it.each<[string, Record<string, unknown>, ToolDisplay | null, string]>([
    // The plan's table
    ["update_event", { eventId: "e1", startTime: "2026-12-29T16:00:00" }, event, 'Change the event "Test S3" (Tue, Dec 29, 2026, 2:00 PM): starts Tue, Dec 29, 2026, 4:00 PM'],
    ["delete_event", { eventId: "e1" }, event, 'Delete the event "Test S3" (Tue, Dec 29, 2026, 2:00 PM)'],
    ["delete_event", { eventId: "e1" }, series, 'Delete every occurrence of "Math class" (first on Mon, Sep 7, 2026, 9:00 AM)'],
    ["respond_to_event", { eventId: "e1", responseStatus: "accepted" }, sync, 'Reply "accepted" to "Team sync" (Wed, Dec 30, 2026, 10:00 AM)'],
    ["tasks_update", { taskId: "t1", title: "Test S3b" }, task, 'Change the task "Test S3" (due Wed, Dec 30, 2026): title "Test S3b"'],
    ["tasks_delete", { taskId: "t1" }, task, 'Delete the task "Test S3" (due Wed, Dec 30, 2026). This can\'t be undone.'],
    ["tasks_complete", { taskId: "t1" }, task, 'Mark "Test S3" (due Wed, Dec 30, 2026) as completed'],
    ["delete_event", { eventId: "e1" }, lostEvent, `Delete an event. ${LOST}`],
    // The lookup failed
    ["update_event", { eventId: "e1", location: "Room 5" }, lostEvent, `Change an event: location "Room 5". ${LOST}`],
    ["respond_to_event", { eventId: "e1", responseStatus: "declined" }, lostEvent, `Reply "declined" to an event. ${LOST}`],
    ["tasks_update", { taskId: "t1", due: "2027-01-01" }, lostTask, `Change a task: due Fri, Jan 1, 2027. ${LOST}`],
    ["tasks_delete", { taskId: "t1" }, lostTask, `Delete a task. ${LOST} This can't be undone.`],
    ["tasks_complete", { taskId: "t1" }, lostTask, `Mark a task as completed. ${LOST}`],
    // No lookup was saved
    ["update_event", { eventId: "e1", summary: "New" }, null, 'Change an event: title "New"'],
    ["delete_event", { eventId: "e1" }, null, "Delete an event"],
    ["respond_to_event", { eventId: "e1", responseStatus: "tentative" }, null, 'Reply "tentative" to an event'],
    ["tasks_update", { taskId: "t1", notes: "Bring ID" }, null, 'Change a task: notes "Bring ID"'],
    ["tasks_delete", { taskId: "t1" }, null, "Delete a task. This can't be undone."],
    ["tasks_complete", { taskId: "t1" }, null, "Mark a task as completed"],
    // An item without a date, a whole series
    ["tasks_complete", { taskId: "t1" }, target("task", "Call mom"), 'Mark "Call mom" as completed'],
    ["update_event", { eventId: "e1", location: "Room 5" }, series, 'Change every occurrence of "Math class" (first on Mon, Sep 7, 2026, 9:00 AM): location "Room 5"'],
    [
      "respond_to_event",
      { eventId: "e1", responseStatus: "declined", responseComment: "Exam that day" },
      series,
      'Reply "declined" to every occurrence of "Math class" (first on Mon, Sep 7, 2026, 9:00 AM), with the comment "Exam that day"',
    ],
  ])("%s %j on %j → %s", (tool, input, display, expected) => {
    expect(show(tool, input, display)).toBe(expected);
  });

  it("names every changed field of an event, or at least says there is more", () => {
    const changes = (input: Record<string, unknown>) => show("update_event", { eventId: "e1", ...input }, target("event", "A"));
    expect(
      changes({
        calendarId: "primary",
        notificationLevel: "ALL",
        summary: "B",
        startTime: "2026-12-30T10:00:00",
        endTime: "2026-12-30T11:00:00",
        timeZone: "Asia/Tokyo",
        description: "Agenda",
        addedAttendees: [{ email: "ann@example.com" }, { displayName: "Bob" }],
        removedAttendeeEmails: ["cy@example.com"],
      }),
    ).toBe(
      'Change the event "A": title "B", starts Wed, Dec 30, 2026, 10:00 AM, ends Wed, Dec 30, 2026, 11:00 AM, time zone "Asia/Tokyo", ' +
        'description "Agenda", adds ann@example.com, (unknown guest), removes cy@example.com',
    );
    expect(changes({ startTime: "2026-12-30", allDay: true })).toBe('Change the event "A": starts Wed, Dec 30, 2026, all day');
    expect(changes({ visibility: "public" })).toBe('Change the event "A": other details');
    expect(changes({ location: "", colorId: "5", someNewField: 1 })).toBe('Change the event "A": location "", other details');
    expect(changes({})).toBe('Change the event "A"');
  });

  it("does not crash on fields of the wrong type, and doesn't hide them", () => {
    const wrong = { summary: 42, startTime: {}, endTime: null, allDay: "yes", location: [], addedAttendees: "ann", removedAttendeeEmails: [] };
    expect(summarizeCall("update_event", wrong, target("event", "A"))).toBe('Change the event "A": other details');
    expect(summarizeCall("update_event", { addedAttendees: [null, 5] }, target("event", "A"))).toBe(
      'Change the event "A": adds (unknown guest), (unknown guest)',
    );
    expect(summarizeCall("tasks_update", { title: 42, due: 5, notes: {} }, target("task", "A"))).toBe('Change the task "A": other details');
    expect(summarizeCall("respond_to_event", { responseStatus: 1 }, target("event", "A"))).toBe('Reply to "A"');
  });

  it("mentions a comment it can't show", () => {
    const reply = (responseComment: unknown) => summarizeCall("respond_to_event", { responseStatus: "accepted", responseComment }, target("event", "A"));
    for (const comment of [42, { text: "Hi" }, ["Hi"], null, "\u200B"]) expect(reply(comment)).toBe('Reply "accepted" to "A", with a comment');
    for (const none of [undefined, ""]) expect(reply(none)).toBe('Reply "accepted" to "A"');
  });

  it("removes invisible and direction-changing characters from the model's text", () => {
    const evil = "a\u202Eb\u200B\nc";
    expect(summarizeCall("tasks_update", { title: evil, notes: evil, due: "2027-01-01\u200B" }, target("task", "A"))).toBe(
      'Change the task "A": title "ab c", due Fri, Jan 1, 2027, notes "ab c"',
    );
    const input = { summary: evil, location: evil, description: evil, timeZone: evil, addedAttendees: [{ email: evil }, "\u200B"], removedAttendeeEmails: [evil] };
    expect(summarizeCall("update_event", input, target("event", "A"))).toBe(
      'Change the event "A": title "ab c", time zone "ab c", location "ab c", description "ab c", adds ab c, (unknown guest), removes ab c',
    );
    expect(summarizeCall("respond_to_event", { responseStatus: evil, responseComment: evil }, target("event", "A"))).toBe(
      'Reply "ab c" to "A", with the comment "ab c"',
    );
  });

  it("still says something changes when nothing visible is left, and shows a cleared field", () => {
    expect(summarizeCall("tasks_update", { title: "\u200B", notes: "  " }, target("task", "A"))).toBe('Change the task "A": other details');
    expect(summarizeCall("tasks_update", { notes: "" }, target("task", "A"))).toBe('Change the task "A": notes ""');
  });

  it("ends cut text with …, and leaves text that fits alone", () => {
    const title = (value: string) => summarizeCall("tasks_update", { title: value }, target("task", "A"));
    expect(title("x".repeat(201))).toBe(`Change the task "A": title "${"x".repeat(200)}…"`);
    expect(title("x".repeat(200))).toBe(`Change the task "A": title "${"x".repeat(200)}"`);
    expect(title("🎓".repeat(201))).toContain(`"${"🎓".repeat(200)}…"`);
  });

  it("cuts long text in an edit", () => {
    const long = "x".repeat(5000);
    expect(summarizeCall("tasks_update", { title: long, notes: long, due: long }, task).length).toBeLessThan(700);
  });

  it("cuts very long titles", () => {
    expect(summarizeCall("tasks_create", { title: "x".repeat(500) }).length).toBeLessThan(230);
  });
});