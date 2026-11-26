import "server-only";
import type { Content, Part } from "@google/genai";

// message.parts ↔ Gemini Content[] (keep thoughtSignature). Phase 2.
type StoredMessage = { role: "user" | "assistant"; content: string; parts: Part[] | null };

/** DB rows -> Gemini history. Assistant rows replay their raw parts so thoughtSignatures survive. */
export function toGeminiContents(messages: StoredMessage[]): Content[] {
    return messages
        .filter((m) => m.content || m.parts?.length)
        .flatMap((m) => {
            const parts = m.parts?.length ? m.parts : [{ text: m.content }];
            return m.role === "assistant" ? turnToContents(parts) : [{ role: "user", parts }];
        });
}

/** One assistant turn may hold model parts AND tool results. Gemini wants the results as separate "user" entries. */
export function turnToContents(parts: Part[]): Content[] {
    const contents: Content[] = [];
    for (const part of parts) {
        const role = part.functionResponse ? "user" : "model";
        const last = contents.at(-1);
        if (last?.role === role) last.parts?.push(part);
        else contents.push({ role, parts: [part] });
    }
    return contents;
}

const isPlainText = (p: Part) =>
    typeof p.text === "string" && !p.thought && !p.thoughtSignature && !p.functionCall;

/** Collect streamed parts: glue neighbouring plain-text chunks, but never merge a part that carries a signature */
export function appendParts(into: Part[], incoming: Part[] = []) {
    for (const part of incoming) {
        const last = into.at(-1);
        if (last && isPlainText(last) && isPlainText(part)) last.text = (last.text ?? "") + part.text;
        else into.push({ ...part });
    }
}