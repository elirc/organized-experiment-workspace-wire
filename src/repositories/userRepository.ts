/**
 * What this file does: Encapsulates user lookup queries used by auth and membership-aware services.
 * What calls it: `src/services/authService.ts`.
 * What it calls: `src/lib/db.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Returning partial user records without the fields the auth flow actually needs, causing later layers to re-query unnecessarily.
 */
import { db } from "@/lib/db";

export const userRepository = {
  findByEmail(email: string) {
    return db.user.findUnique({
      where: {
        email
      }
    });
  }
};
