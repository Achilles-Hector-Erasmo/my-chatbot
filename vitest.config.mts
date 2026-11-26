// Vitest: unit tests for plain functions (no browser, no database, no network). Run: npm test
import { defineConfig } from "vitest/config";

export default defineConfig({
    resolve: {
        tsconfigPaths: true, // "@/..." imports, same as the app
        alias: {
            // Next.js provides "server-only" when it builds the app. Test run outside Next, so use its empty version.
            "server-only": "next/dist/compiled/server-only/empty.js",
        },
    },
    test: {
        environment: "node",
        include: ["src/**/*.test.ts"],
    },
});