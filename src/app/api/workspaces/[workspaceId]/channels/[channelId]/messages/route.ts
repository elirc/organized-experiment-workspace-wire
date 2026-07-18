/**
 * What this file does: Lists channel history, posts a channel message, or updates channel read state.
 * What calls it: Message hooks in `src/hooks`.
 * What it calls: Workspace context resolution, message validation schemas, and `src/services/messageService.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Combining read-state writes with message creation semantics and making the endpoint impossible to reason about.
 */
import { createChannelMessageSchema, updateReadStateSchema } from "@/lib/validation/messageSchemas";
import { ok } from "@/lib/http";
import { handleRouteError } from "@/lib/routeHandler";
import { requireWorkspaceContext } from "@/lib/tenancy/workspaceContext";
import { messageService } from "@/services/messageService";

export async function GET(
  _request: Request,
  context: { params: Promise<{ workspaceId: string; channelId: string }> }
) {
  try {
    const { workspaceId, channelId } = await context.params;
    const workspaceContext = await requireWorkspaceContext(workspaceId);
    const messages = await messageService.listChannelMessages(workspaceContext, channelId);

    return ok({ messages });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ workspaceId: string; channelId: string }> }
) {
  try {
    const { workspaceId, channelId } = await context.params;
    const workspaceContext = await requireWorkspaceContext(workspaceId);
    const json = await request.json();
    const input = createChannelMessageSchema.parse(json);
    const message = await messageService.postChannelMessage(workspaceContext, {
      channelId,
      ...input
    });

    return ok({ message }, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ workspaceId: string; channelId: string }> }
) {
  try {
    const { workspaceId, channelId } = await context.params;
    const workspaceContext = await requireWorkspaceContext(workspaceId);
    const json = await request.json();
    const input = updateReadStateSchema.parse(json);
    const readState = await messageService.markChannelRead(workspaceContext, {
      channelId,
      ...input
    });

    return ok({ readState });
  } catch (error) {
    return handleRouteError(error);
  }
}
