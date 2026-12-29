import "server-only";
import {
    FunctionCallingConfigMode,
    GoogleGenAI,
    ThinkingLevel,
    type Content,
    type FunctionDeclaration,
    type GenerateContentResponse,
} from "@google/genai";
import { env } from "../env";
import { walkModels } from "./fallback";
import { safeThinking, type Thinking } from "./models";

// @google/genai client; generateContentStream along the model chain GEMINI_MODELS 
// A busy model (429/500/503/504) gets one retry, then the next model takes over. A slow one (no first chunk in 10 s)
// keeps running beside the next model, and the first to answer is used. If none answers, they are asked again.
// All before any output.
// Model names come from .env.local (personal AI Studio account, free tier).
const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });

const MODEL_NAMES = env.GEMINI_MODELS.map((m) => m.model);
const THINKING = new Map(env.GEMINI_MODELS.map((m) => [m.model, m.thinking]));
const LEVELS: Record<Thinking, ThinkingLevel> = {
    minimal:ThinkingLevel.MINIMAL,
    low: ThinkingLevel.LOW,
    medium: ThinkingLevel.MEDIUM,
    high: ThinkingLevel.HIGH,
};

type StreamArgs = {
    contents: Content[];
    systemInstruction: string;
    signal?: AbortSignal;
    tools: FunctionDeclaration[];
    allowCalls: boolean; // false on the last step, so the model has to answer in text
    model?: string; // the model this turn already uses
    onWaiting?: () => void; // no model answered yet, and they are being asked again
};
export type ModelStream = {
    model: string;
    fellBackFrom?: string;
    chunks: AsyncGenerator<GenerateContentResponse>;
};

// Starts a stream and waits for its FIRST chunk, so a busy model surfaces here (before any text reaches the user).
async function start(model: string, { contents, systemInstruction, signal, tools, allowCalls }: StreamArgs) {
    const stream = await ai.models.generateContentStream({
        model,
        contents,
        config: {
            systemInstruction,
            abortSignal: signal,
            // Less thinking = a faster first token. safeThinking again here: Gemini 4 answers "minimal" with a 400.
            thinkingConfig: { thinkingLevel: LEVELS[safeThinking(model, THINKING.get(model) ?? "low")] },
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
    // startAt: the next step asks the model that answered the last one first. The others stay as backup.
    const { model, result, fellBackFrom } = await walkModels({
        models: MODEL_NAMES,
        startAt: args.model,
        open: (m, signal) => start(m, { ...args, signal }), // signal = Stop, or another model answered first
        signal: args.signal,
        onWaiting: args.onWaiting,
    });
    return { model, fellBackFrom, chunks: result };
}