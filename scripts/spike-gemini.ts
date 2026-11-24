// Phase 0 + Phase 2 step 1: which Gemini model can this API key use, and does streaming work?
// Run: npx tsx scripts/spike-gemini.ts         -> list models
//      npx tsx scripts/spike-gemini.ts <model> -> also stream one reply from <model>

import { config } from "dotenv";
import { GoogleGenAI } from "@google/genai";

config({ path: ".env.local", quiet: true });

async function main() {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new Error("Set GEMINI_API_KEY in .env.local first");
    const ai = new GoogleGenAI({ apiKey });

    console.log("Models that support generateContent:");
    for await (const m of await ai.models.list()) {
        if (m.supportedActions?.includes("generateContent")) {
            console.log (`  ${m.name?.replace(/^models\//, "")} (${m.displayName})`);
        }
    }
    
    const model = process.argv[2] ?? process.env.GEMINI_MODEL_PRIMARY;
    if (!model) {
        console.log("\nPick one, then run: npx tsx scripts/spike-gemini.ts <model>");
        return;
    }

    console.log(`\nStreaming from ${model}...\n`);
    const started = Date.now();
    let firstChunkMs = 0;

    const stream = await ai.models.generateContentStream({
        model,
        contents: [{ role: "user", parts: [{ text: "In 3 short bullets: how can a calendar + email assistance help a student? " }] }], 
        config: { systemInstruction: "You are a concise, friendly assistant." },
    });

    for await (const chunk of stream) {
        if(!firstChunkMs) firstChunkMs = Date.now() - started;
        process.stdout.write(chunk.text ?? "");
    }
    console.log(`\n\nfirst chunk: ${firstChunkMs} ms * total: ${Date.now() - started} m`);
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});