// Better Auth React client (createAuthClient from "better-auth/react"): signIn.social, signOut, useSession. Phase 1.
import { createAuthClient } from "better-auth/react";

// Same origin as the app, so no baseURL needed.
export const authClient = createAuthClient();
