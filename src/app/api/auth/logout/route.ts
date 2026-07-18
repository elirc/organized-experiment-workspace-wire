/**
 * What this file does: Destroys the current session cookie and backing DB session.
 * What calls it: `src/hooks/useAuth.ts`.
 * What it calls: `src/lib/auth/session.ts` and `src/lib/routeHandler.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Deleting only the cookie and leaving the server-side session valid.
 */
import { destroyAppSession } from "@/lib/auth/session";
import { ok } from "@/lib/http";
import { handleRouteError } from "@/lib/routeHandler";

export async function POST() {
  try {
    await destroyAppSession();
    return ok({ success: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
