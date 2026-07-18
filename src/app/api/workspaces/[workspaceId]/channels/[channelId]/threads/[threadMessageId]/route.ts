/**
 * What this file does: Returns the replies for a specific thread root message.
 * What calls it: `src/hooks/useThreadReplies.ts`.
 * What it calls: Workspace context resolution and `src/services/messageService.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Loading thread replies without verifying channel access first.
 */
import { ok } from "@/lib/http";
import { handleRouteError } from "@/lib/routeHandler";
import { requireWorkspaceContext } from "@/lib/tenancy/workspaceContext";
import { messageService } from "@/services/messageService";

export async function GET(
  _request: Request,
  context: { params: Promise<{ workspaceId: string; channelId: string; threadMessageId: string }> }
) {
  try {
    const { workspaceId, channelId, threadMessageId } = await context.params;
    const workspaceContext = await requireWorkspaceContext(workspaceId);
    const replies = await messageService.listThreadReplies(
      workspaceContext,
      channelId,
      threadMessageId
    );

    return ok({ replies });
  } catch (error) {
    return handleRouteError(error);
  }
}
