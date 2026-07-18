/**
 * What this file does: Lists, creates, or marks read state for direct-message conversation messages.
 * What calls it: DM hooks in `src/hooks`.
 * What it calls: Workspace context resolution, message validation schemas, and `src/services/directMessageService.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Reusing channel logic for DMs and accidentally exposing private conversations via channel-centric access checks.
 */
import { createDirectMessageSchema, updateReadStateSchema } from "@/lib/validation/messageSchemas";
import { ok } from "@/lib/http";
import { handleRouteError } from "@/lib/routeHandler";
import { requireWorkspaceContext } from "@/lib/tenancy/workspaceContext";
import { directMessageService } from "@/services/directMessageService";

export async function GET(
  _request: Request,
  context: { params: Promise<{ workspaceId: string; conversationId: string }> }
) {
  try {
    const { workspaceId, conversationId } = await context.params;
    const workspaceContext = await requireWorkspaceContext(workspaceId);
    const messages = await directMessageService.listMessages(workspaceContext, conversationId);

    return ok({ messages });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ workspaceId: string; conversationId: string }> }
) {
  try {
    const { workspaceId, conversationId } = await context.params;
    const workspaceContext = await requireWorkspaceContext(workspaceId);
    const json = await request.json();
    const input = createDirectMessageSchema.parse(json);
    const message = await directMessageService.postMessage(workspaceContext, {
      conversationId,
      ...input
    });

    return ok({ message }, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ workspaceId: string; conversationId: string }> }
) {
  try {
    const { workspaceId, conversationId } = await context.params;
    const workspaceContext = await requireWorkspaceContext(workspaceId);
    const json = await request.json();
    const input = updateReadStateSchema.parse(json);
    const readState = await directMessageService.markConversationRead(workspaceContext, {
      conversationId,
      ...input
    });

    return ok({ readState });
  } catch (error) {
    return handleRouteError(error);
  }
}
