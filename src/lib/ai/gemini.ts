import "server-only";
import {
    ApiError,
    FunctionCallingConfigMode,
    GoogleGenAI,
    type Content,
    type FunctionDeclaration,
    type GenerateContentResponse,
} from "@google/genai";
import { env } from "../env";

// @google/genai client; generateContentStream with primary model, fallback model on 429/503 before any output (FR-5).
// Model names come from .env.local (personal AI Studio account for API key, free tier)
const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });

type StreamArgs = {
    contents: Content[];
    systemInstruction: string;
    signal?: AbortSignal;
    tools: FunctionDeclaration[];
    allowCalls: boolean; // false on the last step, so the model has to answer in text
    model?: string; // the model this turn already uses
};
export type ModelStream = {
    model: string;
    fellBackFrom?: string;
    chunks: AsyncGenerator<GenerateContentResponse>;
};

export const isRateLimited = (e: unknown) => e instanceof ApiError && e.status === 429;
export const isOverloaded = (e: unknown) => e instanceof ApiError && e.status === 503;

// Starts a stream and waits for its FIRST chunk, so a 429/503 surfaces here (before any text reaches the user).
async function start(model: string, { contents, systemInstruction, signal, tools, allowCalls }: StreamArgs) {
    const stream = await ai.models.generateContentStream({
        model,
        contents,
        config: {
            systemInstruction,
            abortSignal: signal,
            ...(tools.length > 0 && {
                tools: [{ functionDeclarations: tools }],
                toolConfig: {
                    functionCallingConfig: { mode: allowCalls ? FunctionCallingConfigMode.AUTO : FunctionCallingConfigMode.NONE },
                },
            }),
        },
    });
    const iterator = stream[Symbol.asyncIterator]();
    const first = await iterator.next();

    async function* chunks() {
        if (!first.done) yield first.value;
        while (true) {
            const next = await iterator.next();
            if (next.done) return;
            yield next.value;
        }
    }
    return chunks();
}

export async function openModelStream(args: StreamArgs): Promise<ModelStream> {
    // Already fell back earlier in this turn: don't try the busy primary again.
    if (args.model === env.GEMINI_MODEL_FALLBACK) return { model: args.model, chunks: await start(args.model, args) };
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