/**
 * What this file does: Returns unread notifications for the active workspace membership.
 * What calls it: `src/hooks/useNotifications.ts`.
 * What it calls: Workspace context resolution and `src/services/notificationService.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Using the global user ID for unread queries and mixing notifications across workspaces.
 */
import { ok } from "@/lib/http";
import { handleRouteError } from "@/lib/routeHandler";
import { requireWorkspaceContext } from "@/lib/tenancy/workspaceContext";
import { notificationService } from "@/services/notificationService";

export async function GET(
  _request: Request,
  context: { params: Promise<{ workspaceId: string }> }
) {
  try {
    const { workspaceId } = await context.params;
    const workspaceContext = await requireWorkspaceContext(workspaceId);
    const notifications = await notificationService.listUnread(workspaceContext);

    return ok({ notifications });
  } catch (error) {
    return handleRouteError(error);
  }
}
