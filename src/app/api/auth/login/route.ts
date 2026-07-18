/**
 * What this file does: Authenticates a user and issues a session cookie.
 * What calls it: `src/hooks/useAuth.ts` and the login form page.
 * What it calls: `src/lib/validation/authSchemas.ts`, `src/services/authService.ts`, and `src/lib/routeHandler.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Passing unchecked `request.json()` directly to the auth service and widening the attack surface.
 */
import { loginSchema } from "@/lib/validation/authSchemas";
import { handleRouteError } from "@/lib/routeHandler";
import { ok } from "@/lib/http";
import { authService } from "@/services/authService";

export async function POST(request: Request) {
  try {
    const json = await request.json();
    const input = loginSchema.parse(json);
    const user = await authService.login(input);

    return ok({ user });
  } catch (error) {
    return handleRouteError(error);
  }
}
