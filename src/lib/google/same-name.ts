import { visibleText } from "../title";

// Which open tasks have the same name as a new one (C14). Pure, so it is tested without Google.

/** Capitals, extra spaces, invisible characters and the two ways to store a letter like "é" make no difference.
 *  Not cleanTitle: it cuts at 100 characters, so two different long names could look the same. */
const nameKey = (title: string) => visibleText(title).normalize("NFC").toLowerCase();

/** How many of these tasks have that name, and the earliest due date among them. A name that shows nothing matches none. */
export function countSameName(tasks: { title: string; due?: string }[], title: string): { count: number; due?: string } {
  const key = nameKey(title);
  const same = key ? tasks.filter((t) => nameKey(t.title) === key) : [];
  return { count: same.length, due: same.flatMap((t) => t.due ?? []).sort()[0] }; // YYYY-MM-DD sorts by date
}
