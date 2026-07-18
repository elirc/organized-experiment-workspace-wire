/**
 * What this file does: Defines input validation for auth-related routes before requests touch business logic.
 * What calls it: `src/app/api/auth/login/route.ts`.
 * What it calls: `zod`.
 * One thing a junior engineer would likely get wrong when writing something similar: Validating only the frontend form and forgetting the server boundary entirely.
 */
import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().email(),
  // ⚠️ SENIOR NOTE: Even simple auth schemas matter because malformed inputs are a cheap way to trigger noisy downstream auth failures.
  password: z.string().min(8)
});
