import "server-only";
import { ApiError, GoogleGenAI, type Content, type GenerateContentResponse } from "@google/genai";
import { env } from "../env";

// @google/genai client; generateContentStream with primary model, fallback model on 429 before any output (FR-5). Phase 2.
// primary: gemini-3.8-flash, fallback: gemini: gemini-3.6-flash (personal AI Studio account for API key, free tier)
const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });

type StreamArgs = { contents: Content[]; systemInstruction: string; signal?: AbortSignal };
export type ModelStream = {
    model: string;
    fellBackFrom?: string;
    chunks: AsyncGenerator<GenerateContentResponse>;
};

export const isRateLimited = (e: unknown) => e instanceof ApiError && e.status === 429;
export const isOverloaded = (e: unknown) => e instanceof ApiError && e.status === 503;

// Starts a stream and waits for its FIRST chunk, so a 429 surfaces here (before any text reach the user).
async function start(model: string, { contents, systemInstruction, signal }: StreamArgs) {
    const stream = await ai.models.generateContentStream({
        model,
        contents,
        config: { systemInstruction, abortSignal: signal },
    });
    const iterator = stream[Symbol.asyncIterator]();
    const first = await iterator.next();

    async function* chunks() {
        if (!first.done) yield first.value;
        while(true) {
            const next = await iterator.next();
            if (next.done) return;
            yield next.value;
        }
    }
    return chunks();
}

export async function openModelStream(args: StreamArgs): Promise<ModelStream> {
    try {
        return { model: env.GEMINI_MODEL_PRIMARY, chunks: await start(env.GEMINI_MODEL_PRIMARY, args) };
    } catch (e) {
        if (!isRateLimited(e) && !isOverloaded(e)) throw e;
        return {
            model: env.GEMINI_MODEL_FALLBACK,
            fellBackFrom: env.GEMINI_MODEL_PRIMARY,
            chunks: await start(env.GEMINI_MODEL_FALLBACK, args),
        };
    }
}