/**
 * What this file does: Stores and reads durable login sessions from the database.
 * What calls it: `src/lib/auth/session.ts`.
 * What it calls: `src/lib/db.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Forgetting to filter out expired sessions and unintentionally accepting stale cookies.
 */
import { db } from "@/lib/db";

export const sessionRepository = {
  create(input: { userId: string; tokenHash: string; expiresAt: Date }) {
    return db.session.create({ data: input });
  },

  findActiveByTokenHash(tokenHash: string) {
    return db.session.findFirst({
      where: {
        tokenHash,
        expiresAt: {
          gt: new Date()
        }
      },
      include: {
        user: true
      }
    });
  },

  deleteByTokenHash(tokenHash: string) {
    return db.session.deleteMany({
      where: {
        tokenHash
      }
    });
  }
};
