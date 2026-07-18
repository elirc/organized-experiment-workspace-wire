/**
 * What this file does: Reads the current presence snapshot and records presence or typing updates.
 * What calls it: Presence hooks and websocket reconnect helpers.
 * What it calls: Workspace context resolution and `src/services/presenceService.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Treating presence like durable history and forgetting that a snapshot endpoint is often enough to heal ephemeral drift.
 */
import { z } from "zod";

import { ok } from "@/lib/http";
import { handleRouteError } from "@/lib/routeHandler";
import { requireWorkspaceContext } from "@/lib/tenancy/workspaceContext";
import { presenceService } from "@/services/presenceService";

const presenceSchema = z.object({
  status: z.enum(["online", "away"]).optional(),
  isTyping: z.boolean().optional(),
  channelId: z.string().cuid().optional(),
  conversationId: z.string().cuid().optional()
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ workspaceId: string }> }
) {
  try {
    const { workspaceId } = await context.params;
    const workspaceContext = await requireWorkspaceContext(workspaceId);
    const presence = presenceService.snapshot(workspaceContext.workspaceId);

    return ok({ presence });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ workspaceId: string }> }
) {
  try {
    const { workspaceId } = await context.params;
    const workspaceContext = await requireWorkspaceContext(workspaceId);
    const json = await request.json();
    const input = presenceSchema.parse(json);

    if (input.status) {
      const presence = await presenceService.setPresence(workspaceContext, {
        status: input.status
      });

      return ok({ presence });
    }

    const presence = await presenceService.setTyping(workspaceContext, {
      channelId: input.channelId,
      conversationId: input.conversationId,
      isTyping: input.isTyping ?? false
    });

    return ok({ presence });
  } catch (error) {
    return handleRouteError(error);
  }
}
