import "server-only";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { env } from "../env"; // to be removed
import * as schema from "./schema";

// process.env.DATABASE_URL!

// Pooled Neon URL for app traffic (migrations use the direct URL via drizzle.config.ts).
const pool = new Pool({
  connectionString: env.DATABASE_URL,
  connectionTimeoutMillis: 10_000,     // give up on a stuck connect after 10 s (default: OS timeout, ~21 s on Windows)
  idleTimeoutMillis: 30_000,           // keep idle connections 30 s (default 10 s) to avoid ~0.4 s reconnects mid-chat
  keepAlive: true,                     // TCP keep-alive probes on each connection…
  keepAliveInitialDelayMillis: 10_000, // …starting after 10 s idle (0 would mean the OS default: 2 h on Windows)
});

// A dropped idle connection (network blip, Neon closing it) makes the pool emit "error".
// Without a listener, Node treats that as an uncaught exception.
pool.on("error", (err) => console.error("[db] idle client error:", err.message));

export const db = drizzle({ client: pool, schema });