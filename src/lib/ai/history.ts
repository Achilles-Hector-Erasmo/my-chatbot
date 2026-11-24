import "server-only";
import type { Content, Part } from "@google/genai";

// message.parts ↔ Gemini Content[] (keep thoughtSignature). Phase 2.
type StoredMessage = { role: "user" | "assistant"; content: string; parts: Part[] | null };

/** DB rows -> Gemini history. Assistant rows replay their raw parts so thoughSignatures survive.  */
export function toGeminiContents(messages: StoredMessage[]): Content[] {
    return messages
        .filter((m) => m.content || m.parts?.length)
        .map((m) => ({
            role: m.role === "assistant" ? "model" : "user",
            parts: m.parts?.length ? m.parts : [{ text: m.content }],
        }));
}

const isPlainText = (p: Part) =>
    typeof p.text === "string" && !p.thought && !p.thoughtSignature && !p.functionCall;

/** Collect streamed parts: glue neighbouring plain-text chunks, but never merege a part that carries a signature */
export function appendParts(into: Part[], incoming: Part[] = []) {
    for (const part of incoming) {
        const last = into.at(-1);
        if (last && isPlainText(last) && isPlainText(part)) last.text = (last.text ?? "") + part.text;
        else into.push({ ...part });
    }
}

/** The text the user sees (no though parts). */
export const visibleText = (parts: Part[]) =>
    parts.filter((p) => p.text && !p.thought ).map((p) => p.text).join("");