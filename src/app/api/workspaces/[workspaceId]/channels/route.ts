/**
 * What this file does: Lists accessible channels or creates a new channel inside the current workspace.
 * What calls it: `src/hooks/useChannels.ts` and the workspace shell page.
 * What it calls: `src/lib/tenancy/workspaceContext.ts`, `src/lib/validation/channelSchemas.ts`, and `src/services/channelService.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Trusting the `workspaceId` URL param without resolving the authenticated membership first.
 */
import { createChannelSchema } from "@/lib/validation/channelSchemas";
import { ok } from "@/lib/http";
import { handleRouteError } from "@/lib/routeHandler";
import { requireWorkspaceContext } from "@/lib/tenancy/workspaceContext";
import { channelService } from "@/services/channelService";

export async function GET(
  _request: Request,
  context: { params: Promise<{ workspaceId: string }> }
) {
  try {
    const { workspaceId } = await context.params;
    const workspaceContext = await requireWorkspaceContext(workspaceId);
    const channels = await channelService.listChannels(workspaceContext);

    return ok({ channels });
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
    const input = createChannelSchema.parse(json);
    const channel = await channelService.createChannel(workspaceContext, input);

    return ok({ channel }, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}
