/**
 * What this file does: Creates, verifies, and destroys cookie-backed sessions stored in the database.
 * What calls it: Auth routes, `src/lib/tenancy/workspaceContext.ts`, and protected API handlers.
 * What it calls: `src/repositories/sessionRepository.ts`, `src/lib/errors.ts`, and Node crypto helpers.
 * One thing a junior engineer would likely get wrong when writing something similar: Storing the raw session token in the database instead of a hash, which turns a DB leak into immediate account compromise.
 */
import { cookies } from "next/headers";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import { AuthenticationError } from "@/lib/errors";
import { sessionRepository } from "@/repositories/sessionRepository";
import type { AuthenticatedSession } from "@/types/auth";

const SESSION_COOKIE = "ww_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7;

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function safeTokenMatch(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);

  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return timingSafeEqual(leftBuffer, rightBuffer);
}

export async function createAppSession(userId: string) {
  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await sessionRepository.create({
    userId,
    tokenHash,
    expiresAt
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt
  });
}

export async function destroyAppSession() {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE)?.value;

  if (rawToken) {
    await sessionRepository.deleteByTokenHash(hashToken(rawToken));
  }

  cookieStore.delete(SESSION_COOKIE);
}

export async function readAppSession(): Promise<AuthenticatedSession | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE)?.value;

  return readAppSessionFromToken(rawToken);
}

export async function readAppSessionFromToken(rawToken?: string | null): Promise<AuthenticatedSession | null> {
  if (!rawToken) {
    return null;
  }

  const storedSession = await sessionRepository.findActiveByTokenHash(hashToken(rawToken));

  if (!storedSession) {
    return null;
  }

  // ⚠️ SENIOR NOTE: We re-check the hash against the original token so a future refactor cannot accidentally trust partially matched credentials.
  if (!safeTokenMatch(storedSession.tokenHash, hashToken(rawToken))) {
    throw new AuthenticationError("Invalid session token");
  }

  return {
    user: {
      id: storedSession.user.id,
      email: storedSession.user.email,
      displayName: storedSession.user.displayName
    },
    expiresAt: storedSession.expiresAt
  };
}

export async function requireAppSession() {
  const session = await readAppSession();

  if (!session) {
    throw new AuthenticationError();
  }

  return session;
}
