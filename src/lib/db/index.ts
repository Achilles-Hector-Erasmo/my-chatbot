import "server-only";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { env } from "../env"; // to be removed after spike
import * as schema from "./schema";

// Pooled Neon URL for app traffic. Switch to env.DATABASE_URL once env.ts exists.
// process.env.DATABASE_URL!

const pool = new Pool({ connectionString: env.DATABASE_URL });
export const db = drizzle({ client: pool, schema });

