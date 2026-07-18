/**
 * What this file does: Validates channel create/list request input shapes.
 * What calls it: Channel API routes and service tests.
 * What it calls: `zod`.
 * One thing a junior engineer would likely get wrong when writing something similar: Accepting free-form visibility strings and discovering bad data only after it reaches the database.
 */
import { z } from "zod";

export const createChannelSchema = z.object({
  name: z
    .string()
    .min(2)
    .max(80)
    // ⚠️ SENIOR NOTE: Constraining channel names here keeps routing, mentions, and search filters from inheriting unbounded free-form identifiers.
    .regex(/^[a-z0-9-]+$/, "Use lowercase letters, numbers, and hyphens only"),
  description: z.string().max(240).optional(),
  visibility: z.enum(["PUBLIC", "PRIVATE"]),
  initialMemberIds: z.array(z.string().cuid()).max(25).default([])
});
