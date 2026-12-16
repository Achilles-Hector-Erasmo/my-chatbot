// GEMINI_MODELS entries: "model" or "model:thinking". Pure, so env.ts and the tests can both use it.
//   "gemini-3.6-flash:minimal, gemini-4-hydrogen:medium, gemini-3.8-flash"
//   → [{ model: "gemini-3.6-flash", thinking: "minimal" }, { model: "gemini-4-hydrogen", thinking: "medium" }, { model: "gemini-3.8-flash", thinking: "low" }]

export const THINKING_LEVELS = ["minimal", "low", "medium", "high"] as const;
export type Thinking = (typeof THINKING_LEVELS)[number];
export type ModelEntry = { model: string; thinking: Thinking };

const DEFAULT_THINKING: Thinking = "low"; // quick first token; the answers here are short, tool-driven replies

/** Gemini 4 models reject "minimal" (HTTP 400), so they get "low" instead. */
export function safeThinking(model: string, thinking: Thinking): Thinking {
  return thinking === "minimal" && /^(models\/)?gemini-4/.test(model) ? "low" : thinking;
}

/** Throws on an unknown thinking level, so env.ts can refuse to start with a clear message. */
export function parseModels(list: string): ModelEntry[] {
  return list
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [model, level = DEFAULT_THINKING] = entry.split(":").map((s) => s.trim());
      const thinking = level.toLowerCase();
      if (!isThinking(thinking)) throw new Error(`"${entry}": thinking must be one of ${THINKING_LEVELS.join(", ")}`);
      return { model, thinking: safeThinking(model, thinking) };
    });
}

const isThinking = (s: string): s is Thinking => (THINKING_LEVELS as readonly string[]).includes(s);