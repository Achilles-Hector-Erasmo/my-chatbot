// The rule for chat names (C6), shared by the rename box and PATCH /api/conversations/[id].

export const TITLE_MAX = 100;
export const EMPTY_TITLE = "The name can't be empty.";

// Invisible format characters (\p{Cf}, such as U+200B), except the ones that carry meaning:
// U+200C and U+200D join letters and emoji (👨‍👩‍👧), and U+E0020–E007F spell out flags such as Scotland's.
const INVISIBLE = /(?![\u200C\u200D\u{E0020}-\u{E007F}])\p{Cf}/gu;
// A name made only of these shows nothing, joiners included.
const BLANK = /^[\s\p{Cf}\p{Default_Ignorable_Code_Point}]*$/u;

/** The name as it is saved, or null when nothing visible is left. */
export function cleanTitle(raw: string): string | null {
  if (BLANK.test(raw)) return null;
  const title = raw.replace(INVISIBLE, "").replace(/\s+/g, " ").trim();
  return Array.from(title).slice(0, TITLE_MAX).join("").trimEnd(); // Array.from: never cuts an emoji's code point in half
}
