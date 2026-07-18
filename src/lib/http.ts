/**
 * What this file does: Provides small JSON response helpers so route handlers stay consistent.
 * What calls it: Route handlers under `src/app/api`.
 * What it calls: `NextResponse`.
 * One thing a junior engineer would likely get wrong when writing something similar: Returning ad hoc response shapes that force frontend code to special-case every endpoint.
 */
import { NextResponse } from "next/server";

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json({ data }, init);
}

export function fail(status: number, message: string, details?: unknown) {
  return NextResponse.json(
    {
      error: {
        message,
        details
      }
    },
    { status }
  );
}
