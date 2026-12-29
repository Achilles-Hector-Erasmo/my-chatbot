// The home screen of an empty chat: what's overdue, due today and coming up. Reads Google directly, so it works when Gemini is down.
// Saved tasks show at once and are replaced when Google answers (S1). Events always come from Google.
// Async server component; render it inside <Suspense> (Cache Components: the session is request data).
import { Suspense, type ReactNode } from "react";
import { after, connection } from "next/server";
import { EventList } from "@/components/chat/cards/EventList";
import { TaskList } from "@/components/chat/cards/TaskList";
import { getSavedTasks, saveTasks } from "@/lib/db/queries";
import { getGoogleToken } from "@/lib/google";
import { listEvents } from "@/lib/google/calendar";
import { listOpenTasks } from "@/lib/google/tasks";
import { todayIn } from "@/lib/push/digest";
import { requireUser } from "@/lib/session";
import type { ToolDisplay } from "@/lib/stream/types";
import { endOfUpcoming, groupTasks, UPCOMING_DAYS } from "@/lib/today/agenda";
import { savedNote, whyNoList, type NoList } from "@/lib/today/sync";

type Tasks = Extract<ToolDisplay, { kind: "tasks" }>["items"];
type Events = Awaited<ReturnType<typeof listEvents>>;

export async function TodayPanel() {
  await connection(); // after each page load, Next prerenders the page once more for later clicks: no queries or Google calls for that
  const user = await requireUser();
  // Without a copy the panel still works: it waits for Google.
  const copy = await getSavedTasks(user.id).catch((e) => logDbError("reading the saved tasks", e));

  // Started, not awaited: the saved tasks show while these run. They never reject.
  const now = new Date();
  const today = todayIn(now);
  const token = getGoogleToken(user.id);
  const tasks = askGoogle(token, listOpenTasks);
  const events = askGoogle(token, (t) => listEvents(t, now, endOfUpcoming(today)));

  if (copy) {
    after(async () => {
      const fresh = await tasks;
      if (typeof fresh !== "string") await saveTasks(user.id, fresh, copy.now).catch((e) => logDbError("saving the tasks", e));
    });
  }

  if (!copy?.syncedAt) {
    const [freshTasks, freshEvents] = await Promise.all([tasks, events]);
    if (freshTasks === "expired" || freshEvents === "expired") return <ConnectGoogle />;
    return (
      <Columns>
        <TasksCard today={today} tasks={freshTasks === "failed" ? null : freshTasks} />
        <EventsCard events={freshEvents} />
      </Columns>
    );
  }

  const saved = copy.tasks.map((t) => ({ ...t, status: "needsAction" })); // the copy holds open tasks only
  return (
    <Columns>
      <Suspense fallback={<TasksCard today={today} tasks={saved} updating />}>
        <FreshTasks today={today} tasks={tasks} saved={saved} syncedAt={copy.syncedAt} now={copy.now} />
      </Suspense>
      <Suspense fallback={<SkeletonCard title="Events" />}>
        <FreshEvents events={events} />
      </Suspense>
    </Columns>
  );
}

/** Google's list, or why there is none. */
async function askGoogle<T>(token: Promise<string | null>, list: (token: string) => Promise<T>): Promise<T | NoList> {
  try {
    const t = await token;
    return t ? await list(t) : "expired";
  } catch (e) {
    console.error("[today]", String(e));
    return whyNoList(e);
  }
}

/** Only the database's own message: Drizzle's error also holds the values, and those are the user's task titles. */
function logDbError(doing: string, e: unknown): null {
  console.error(`[today] ${doing}:`, e instanceof Error && e.cause instanceof Error ? e.cause.message : "failed");
  return null;
}

type FreshTasksProps = { today: string; tasks: Promise<Tasks | NoList>; saved: Tasks; syncedAt: Date; now: Date };

async function FreshTasks({ today, tasks, saved, syncedAt, now }: FreshTasksProps) {
  const fresh = await tasks;
  if (typeof fresh === "string") return <TasksCard today={today} tasks={saved} note={savedNote(fresh, syncedAt, now)} />;
  return <TasksCard today={today} tasks={fresh} />;
}

async function FreshEvents({ events }: { events: Promise<Events | NoList> }) {
  return <EventsCard events={await events} />;
}

type TasksCardProps = { today: string; tasks: Tasks | null; updating?: boolean; note?: string };

/** tasks null = they couldn't be loaded, and there is no copy. */
function TasksCard({ today, tasks, updating, note }: TasksCardProps) {
  return (
    <Card title="Tasks" aside={updating && "Updating…"}>
      {note && <p className="text-xs text-muted">{note}</p>}
      {tasks ? <TaskGroups today={today} tasks={tasks} /> : <Failed what="tasks" />}
    </Card>
  );
}

function EventsCard({ events }: { events: Events | NoList }) {
  return (
    <Card title="Events">
      {events === "expired" ? (
        <p className="text-muted">Sign in again to see your events.</p>
      ) : events === "failed" ? (
        <Failed what="events" />
      ) : events.length === 0 ? (
        <p className="text-muted">No events in the next {UPCOMING_DAYS} days.</p>
      ) : (
        <Group title={`Next ${UPCOMING_DAYS} days`}>
          {/* No links: clicking an item does nothing here (the cards in the chat do link to Google Calendar) */}
          <EventList kind="events" items={events.map((e) => ({ ...e, link: undefined }))} />
        </Group>
      )}
    </Card>
  );
}

function TaskGroups({ today, tasks }: { today: string; tasks: Tasks }) {
  const groups = groupTasks(tasks, today);
  if (!groups.overdue.length && !groups.today.length && !groups.upcoming.length) {
    return <p className="text-muted">Nothing due in the next {UPCOMING_DAYS} days.</p>;
  }
  return (
    <>
      {groups.overdue.length > 0 && (
        <Group title="Overdue" warn>
          <TaskList kind="tasks" items={groups.overdue} />
        </Group>
      )}
      {groups.today.length > 0 && (
        <Group title="Today">
          {/* The heading already says when */}
          <TaskList kind="tasks" items={groups.today.map((t) => ({ ...t, due: undefined }))} />
        </Group>
      )}
      {groups.upcoming.length > 0 && (
        <Group title={`Next ${UPCOMING_DAYS} days`}>
          <TaskList kind="tasks" items={groups.upcoming} />
        </Group>
      )}
    </>
  );
}

/** The normal state for testers: in Testing mode, Google access ends after 7 days. */
export function ConnectGoogle() {
  return (
    <div className="rounded-xl border bg-surface p-4 text-sm">
      <h2 className="font-semibold">Connect Google to see your tasks and events</h2>
      <p className="mt-1 text-muted">
        Google access isn&apos;t set up or has expired. Sign out and sign in again to connect it. You can still chat.
      </p>
    </div>
  );
}

/** Shown while Google answers and nothing is saved: the same two cards, with bars instead of text. */
export function TodaySkeleton() {
  return (
    <Columns>
      <SkeletonCard title="Tasks" />
      <SkeletonCard title="Events" />
    </Columns>
  );
}

function SkeletonCard({ title }: { title: string }) {
  return (
    <Card title={title}>
      <p className="sr-only">Loading…</p>
      <div aria-hidden="true" className="flex flex-col gap-3 motion-safe:animate-pulse">
        {["w-1/4", "w-3/4", "w-2/3", "w-1/2"].map((width) => (
          <div key={width} className={`h-3 rounded bg-hairline ${width}`} />
        ))}
      </div>
    </Card>
  );
}

function Columns({ children }: { children: ReactNode }) {
  return <div className="grid gap-3 sm:grid-cols-2">{children}</div>;
}

// min-h: a short list takes as much room as the skeleton, so the usual case doesn't jump.
// aside: a word on the heading's own line, so it can come and go without moving the list.
function Card({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex min-h-40 min-w-0 flex-col gap-3 rounded-xl border bg-surface p-4 text-sm wrap-anywhere">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        {aside && <p className="text-xs text-muted">{aside}</p>}
      </div>
      {children}
    </section>
  );
}

function Group({ title, warn = false, children }: { title: string; warn?: boolean; children: ReactNode }) {
  return (
    <div>
      <h3 className={`mb-1 text-xs font-medium ${warn ? "text-warn" : "text-muted"}`}>{title}</h3>
      {children}
    </div>
  );
}

function Failed({ what }: { what: string }) {
  return <p className="text-muted">Couldn&apos;t load your {what} right now.</p>;
}
