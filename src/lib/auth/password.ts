/**
 * What this file does: Wraps password hashing and comparison so auth logic stays out of route handlers.
 * What calls it: `src/services/authService.ts`.
 * What it calls: `bcryptjs`.
 * One thing a junior engineer would likely get wrong when writing something similar: Reusing a weak or inconsistent hashing strategy across registration and login code.
 */
import { compare, hash } from "bcryptjs";

const PASSWORD_ROUNDS = 12;

export async function hashPassword(password: string) {
  return hash(password, PASSWORD_ROUNDS);
}

export async function verifyPassword(password: string, passwordHash: string) {
  return compare(password, passwordHash);
}
