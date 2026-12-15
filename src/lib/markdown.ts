// A small Markdown reader for Gemini replies: text → plain data (no HTML strings), rendered by <Markdown>.
// Covers what the model writes: paragraphs, headings, lists (nested), code, tables, rules, **bold**, *italic*,
// `code` and links. Links are kept only for https/http/mailto; anything else stays plain text.
// Half-written syntax while streaming ("**bol") shows as typed, and becomes bold once it closes.

export type Inline =
  | { t: "text"; v: string }
  | { t: "code"; v: string }
  | { t: "strong"; c: Inline[] }
  | { t: "em"; c: Inline[] }
  | { t: "link"; href: string; c: Inline[] }
  | { t: "br" };

export type ListItem = { depth: number; marker: string; c: Inline[] }; // marker: "•" or "1." as written

export type Block =
  | { t: "p"; c: Inline[] }
  | { t: "h"; level: 1 | 2 | 3; c: Inline[] }
  | { t: "code"; v: string }
  | { t: "list"; items: ListItem[] }
  | { t: "table"; head: Inline[][]; rows: Inline[][][] }
  | { t: "hr" };

const FENCE = /^\s*```/;
const HEADING = /^(#{1,6})\s+(.*)$/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
const LIST_ITEM = /^(\s*)(?:[-*+]|(\d{1,9})[.)])\s+(.*)$/;
const TABLE_ROW = /^\s*\|/;
const TABLE_DIVIDER = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;

const startsBlock = (line: string, next = "") =>
  FENCE.test(line) || HEADING.test(line) || RULE.test(line) || LIST_ITEM.test(line) || isTableStart(line, next);
const isTableStart = (line: string, next: string) => TABLE_ROW.test(line) && TABLE_DIVIDER.test(next);

export function parseBlocks(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }

    if (FENCE.test(line)) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !FENCE.test(lines[i])) body.push(lines[i++]);
      i++; // the closing fence (still missing while streaming: the rest is code)
      blocks.push({ t: "code", v: body.join("\n") });
      continue;
    }

    const heading = line.match(HEADING);
    if (heading) {
      blocks.push({ t: "h", level: Math.min(heading[1].length, 3) as 1 | 2 | 3, c: parseInline(heading[2]) });
      i++;
      continue;
    }

    if (RULE.test(line)) {
      blocks.push({ t: "hr" });
      i++;
      continue;
    }

    if (isTableStart(line, lines[i + 1])) {
      const head = cells(line);
      i += 2; // header + divider
      const rows: Inline[][][] = [];
      while (i < lines.length && TABLE_ROW.test(lines[i])) rows.push(cells(lines[i++]));
      blocks.push({ t: "table", head, rows });
      continue;
    }

    if (LIST_ITEM.test(line)) {
      const items: ListItem[] = [];
      const indents: number[] = []; // open nesting levels, by indent width
      while (i < lines.length && lines[i].trim()) {
        const item = lines[i].match(LIST_ITEM);
        if (item) {
          const indent = item[1].length;
          while (indents.length && indent < indents[indents.length - 1]) indents.pop();
          if (!indents.length || indent > indents[indents.length - 1]) indents.push(indent);
          items.push({ depth: indents.length - 1, marker: item[2] ? `${item[2]}.` : "•", c: parseInline(item[3]) });
        } else if (/^\s/.test(lines[i]) && items.length) {
          const last = items[items.length - 1]; // an indented line continues the item above
          last.c.push({ t: "br" }, ...parseInline(lines[i].trim()));
        } else break;
        i++;
      }
      blocks.push({ t: "list", items });
      continue;
    }

    // Paragraph: lines until a blank one or another block. Single line breaks are kept (chat style).
    const c: Inline[] = [];
    while (i < lines.length && lines[i].trim() && !(c.length && startsBlock(lines[i], lines[i + 1]))) {
      if (c.length) c.push({ t: "br" });
      c.push(...parseInline(lines[i].trim()));
      i++;
    }
    blocks.push({ t: "p", c });
  }
  return blocks;
}

function cells(row: string): Inline[][] {
  return row
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => parseInline(cell.trim()));
}

const INLINE = new RegExp(
  [
    "`(?<code>[^`]+)`",
    "\\*\\*(?<strong>\\S(?:.*?\\S)?)\\*\\*",
    "(?<!\\w)__(?<strong2>\\S(?:.*?\\S)?)__(?!\\w)",
    "\\*(?<em>\\S(?:[^*]*?\\S)?)\\*",
    "(?<!\\w)_(?<em2>\\S(?:[^_]*?\\S)?)_(?!\\w)", // not inside snake_case words
    "\\[(?<label>[^\\]]+)\\]\\((?<href>[^)\\s]+)\\)",
    "(?<url>https?://[^\\s<>()\\[\\]]*[^\\s<>()\\[\\].,;:!?'\"*_])",
  ].join("|"),
  "g",
);

const SAFE_HREF = /^(https?:\/\/|mailto:)/i;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    const g = m.groups ?? {};
    if (m.index > last) out.push({ t: "text", v: text.slice(last, m.index) });
    if (g.code !== undefined) out.push({ t: "code", v: g.code });
    else if (g.strong !== undefined || g.strong2 !== undefined) out.push({ t: "strong", c: parseInline(g.strong ?? g.strong2) });
    else if (g.em !== undefined || g.em2 !== undefined) out.push({ t: "em", c: parseInline(g.em ?? g.em2) });
    else if (g.label !== undefined) {
      const label = parseInline(g.label);
      if (SAFE_HREF.test(g.href)) out.push({ t: "link", href: g.href, c: label });
      else out.push(...label); // javascript:, data:, relative paths: text only
    } else if (g.url !== undefined) out.push({ t: "link", href: g.url, c: [{ t: "text", v: g.url }] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ t: "text", v: text.slice(last) });
  return out;
}