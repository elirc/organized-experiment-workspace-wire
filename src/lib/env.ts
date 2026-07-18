/**
 * What this file does: Validates process environment variables once and exports a typed config object.
 * What calls it: `src/lib/db.ts`, auth helpers, upload handlers, and any server module that needs config.
 * What it calls: `zod` parsing only.
 * One thing a junior engineer would likely get wrong when writing something similar: Reading `process.env` ad hoc across the codebase and discovering missing secrets only at runtime.
 */
import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().url(),
  SESSION_SECRET: z.string().min(32),
  NEXT_PUBLIC_APP_NAME: z.string().default("Workspace Wire"),
  UPLOAD_ROOT: z.string().default("uploads")
});

export const env = envSchema.parse({
  DATABASE_URL: process.env.DATABASE_URL,
  SESSION_SECRET: process.env.SESSION_SECRET,
  NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME,
  UPLOAD_ROOT: process.env.UPLOAD_ROOT
});
