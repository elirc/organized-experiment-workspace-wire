/**
 * What this file does: Validates message, thread, read-state, and sync inputs at the HTTP boundary.
 * What calls it: Message, attachment, and sync API routes.
 * What it calls: `zod`.
 * One thing a junior engineer would likely get wrong when writing something similar: Treating empty strings and whitespace-only messages as valid because "the UI already prevents that."
 */
import { z } from "zod";

const baseMessageSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, "Message content is required")
    // ⚠️ SENIOR NOTE: Message-size limits protect search, sync payload size, and websocket fanout cost at the same time.
    .max(4000, "Messages are capped to keep search and sync payloads bounded"),
  attachmentIds: z.array(z.string().cuid()).max(5).default([])
});

export const createChannelMessageSchema = baseMessageSchema.extend({
  parentMessageId: z.string().cuid().optional()
});

export const createDirectMessageSchema = baseMessageSchema;

export const syncQuerySchema = z.object({
  after: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50)
});

export const updateReadStateSchema = z.object({
  lastReadEventId: z.number().int().min(0)
});
