/**
 * What this file does: Converts thrown domain errors and Zod errors into consistent API responses.
 * What calls it: Every route handler under `src/app/api`.
 * What it calls: `src/lib/errors.ts`, `src/lib/http.ts`, and `zod`.
 * One thing a junior engineer would likely get wrong when writing something similar: Letting every route invent its own error shape and making the client layer brittle.
 */
import { ZodError } from "zod";

import { AppError } from "@/lib/errors";
import { fail } from "@/lib/http";

export function handleRouteError(error: unknown) {
  if (error instanceof ZodError) {
    return fail(400, "Invalid request payload", error.flatten());
  }

  if (error instanceof AppError) {
    return fail(error.status, error.message, error.details);
  }

  return fail(500, "Unexpected server error");
}
