/**
 * What this file does: Validates search query parameters before search logic reaches the repository.
 * What calls it: `src/app/api/workspaces/[workspaceId]/search/route.ts`.
 * What it calls: `zod`.
 * One thing a junior engineer would likely get wrong when writing something similar: Allowing unbounded search strings or page sizes and accidentally creating an expensive endpoint.
 */
import { z } from "zod";

export const searchMessagesSchema = z.object({
  query: z.string().trim().min(2).max(120),
  limit: z.coerce.number().int().min(1).max(50).default(20)
});
