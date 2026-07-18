/**
 * What this file does: Owns the singleton Prisma client used by repositories and seed scripts.
 * What calls it: Every repository in `src/repositories`.
 * What it calls: `@prisma/client` and `src/lib/env.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Creating a new Prisma client per request and exhausting database connections in development.
 */
import { PrismaClient } from "@prisma/client";

import { env } from "@/lib/env";

declare global {
  // eslint-disable-next-line no-var
  var __workspaceWirePrisma__: PrismaClient | undefined;
}

export const db =
  global.__workspaceWirePrisma__ ??
  new PrismaClient({
    datasources: {
      db: {
        url: env.DATABASE_URL
      }
    }
  });

if (process.env.NODE_ENV !== "production") {
  global.__workspaceWirePrisma__ = db;
}
