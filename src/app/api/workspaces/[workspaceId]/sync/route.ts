/**
 * What this file does: Replays durable workspace events after a client reconnects.
 * What calls it: Sync hooks and websocket reconnect logic.
 * What it calls: Workspace context resolution, sync query validation, and `src/services/syncService.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Returning the whole event log on every reconnect instead of forcing a bounded cursor-based replay.
 */
import { ok } from "@/lib/http";
import { handleRouteError } from "@/lib/routeHandler";
import { requireWorkspaceContext } from "@/lib/tenancy/workspaceContext";
import { syncQuerySchema } from "@/lib/validation/messageSchemas";
import { syncService } from "@/services/syncService";

export async function GET(
  request: Request,
  context: { params: Promise<{ workspaceId: string }> }
) {
  try {
    const { workspaceId } = await context.params;
    const workspaceContext = await requireWorkspaceContext(workspaceId);
    const { searchParams } = new URL(request.url);
    const input = syncQuerySchema.parse({
      after: searchParams.get("after") ?? undefined,
      limit: searchParams.get("limit") ?? undefined
    });
    const sync = await syncService.syncWorkspace(workspaceContext, input);

    return ok(sync);
  } catch (error) {
    return handleRouteError(error);
  }
}
