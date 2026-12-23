// The home screen of an empty chat: what's overdue, due today and coming up. Reads Google directly, so it works when Gemini is down.
// Async server component; render it inside <Suspense> (Cache Components: the session is request data).
import type { ReactNode } from "react";
import { EventList } from "@/components/chat/cards/EventList";
import { TaskList } from "@/components/chat/cards/TaskList";
import { getGoogleToken } from "@/lib/google";
import { listEvents } from "@/lib/google/calendar";
import { listTasks } from "@/lib/google/tasks";
import { todayIn } from "@/lib/push/digest";
import { requireUser } from "@/lib/session";
import { addDays, endOfUpcoming, groupTasks, UPCOMING_DAYS } from "@/lib/today/agenda";

type Tasks = Awaited<ReturnType<typeof listTasks>>;
type Events = Awaited<ReturnType<typeof listEvents>>;

export async function TodayPanel() {
  const user = await requireUser();
  const token = await getGoogleToken(user.id);
  if (!token) return <ConnectGoogle />;

  const now = new Date();
  const today = todayIn(now);
  // allSettled: if one of the two fails, the other list still shows.
  const [tasks, events] = await Promise.allSettled([
    listTasks(token, { limit: 100, dueMax: addDays(today, UPCOMING_DAYS + 1) }), // groupTasks makes the exact cut
    listEvents(token, now, endOfUpcoming(today)),
  ]);

  const errors = [tasks, events].flatMap((r) => (r.status === "rejected" ? [String(r.reason)] : []));
  for (const error of errors) console.error("[today]", error);
  if (errors.some((e) => e.includes("HTTP 401"))) return <ConnectGoogle />; // access was removed in the Google account

  return (
    <Agenda
      today={today}
      tasks={tasks.status === "fulfilled" ? tasks.value : null}
      events={events.status === "fulfilled" ? events.value : null}
    />
  );
}

/** Two short lists, tasks first. null = that list couldn't be loaded. */
export function Agenda({ today, tasks, events }: { today: string; tasks: Tasks | null; events: Events | null }) {
  return (
    <Columns>
      <Card title="Tasks">{tasks ? <TaskGroups today={today} tasks={tasks} /> : <Failed what="tasks" />}</Card>
      <Card title="Events">
        {!events ? (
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
    </Columns>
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

/** Shown while Google answers: the same two cards, with bars instead of text. */
export function TodaySkeleton() {
  return (
    <>
      <p className="sr-only">Loading your tasks and events…</p>
      <div aria-hidden="true">
        <Columns>
          {["Tasks", "Events"].map((title) => (
            <Card key={title} title={title}>
              <div className="flex flex-col gap-3 motion-safe:animate-pulse">
                {["w-1/4", "w-3/4", "w-2/3", "w-1/2"].map((width) => (
                  <div key={width} className={`h-3 rounded bg-hairline ${width}`} />
                ))}
              </div>
            </Card>
          ))}
        </Columns>
      </div>
    </>
  );
}

function Columns({ children }: { children: ReactNode }) {
  return <div className="grid gap-3 sm:grid-cols-2">{children}</div>;
}

// min-h: a short list takes as much room as the skeleton, so the usual case doesn't jump.
function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex min-h-40 min-w-0 flex-col gap-3 rounded-xl border bg-surface p-4 text-sm wrap-anywhere">
      <h2 className="font-semibold">{title}</h2>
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
