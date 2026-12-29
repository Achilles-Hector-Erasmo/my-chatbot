// Versions of a question (M2). The messages of a chat form a tree: each one names the message before it (parentId).
// A "line" is one way through that tree, from a first message down: what the screen shows and what Gemini reads.
// Pure, so it is tested without a database. Every function expects all messages of one chat, oldest first.
type Row = { id: string; role: string; parentId: string | null };

/** A chat from before M2 has no active leaf and no parents: each message follows the one saved before it. */
export function withParents<T extends Row>(rows: T[], activeLeafId: string | null): T[] {
  if (activeLeafId !== null) return rows;
  return rows.map((row, i) => ({ ...row, parentId: rows[i - 1]?.id ?? null }));
}

/** The messages from the first one down to this one. A null id = before the first message, so none.
 *  Returns null if the message isn't in this chat. */
export function lineTo<T extends Row>(rows: T[], id: string | null): T[] | null {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const line: T[] = [];
  for (let next = id; next !== null; ) {
    const row = byId.get(next);
    if (!row) return null;
    line.push(row);
    next = row.parentId;
  }
  return line.reverse();
}

/** The line on screen. If the active leaf is missing, the newest message counts. */
export function activeLine<T extends Row>(rows: T[], activeLeafId: string | null): T[] {
  const linked = withParents(rows, activeLeafId);
  return (activeLeafId && lineTo(linked, activeLeafId)) || (lineTo(linked, linked.at(-1)?.id ?? null) ?? []);
}

/** The ids of all versions of a question, oldest first, itself included. Only questions have versions:
 *  for a reply, or an id that isn't in this chat, the list is empty. */
export function versionsOf(rows: Row[], id: string): string[] {
  const question = rows.find((row) => row.id === id);
  if (question?.role !== "user") return [];
  return rows.filter((row) => row.role === "user" && row.parentId === question.parentId).map((row) => row.id);
}

/** The newest message below this one, or itself if nothing follows it: where switching to a version goes. */
export function newestEnd(rows: Row[], id: string): string {
  const below = new Set([id]);
  let end = id;
  for (const row of rows) {
    if (row.parentId === null || !below.has(row.parentId)) continue;
    below.add(row.id); // a message is always saved after its parent, so one pass finds them all
    end = row.id;
  }
  return end;
}
