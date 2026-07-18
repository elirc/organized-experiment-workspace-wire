/**
 * What this file does: Searches messages the caller is authorized to see inside one workspace.
 * What calls it: `src/hooks/useSearchMessages.ts`.
 * What it calls: Workspace context resolution, `src/lib/validation/searchSchemas.ts`, and `src/services/searchService.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Treating search like a read-only utility and forgetting it still needs the same authorization rigor as any other endpoint.
 */
import { ok } from "@/lib/http";
import { handleRouteError } from "@/lib/routeHandler";
import { requireWorkspaceContext } from "@/lib/tenancy/workspaceContext";
import { searchMessagesSchema } from "@/lib/validation/searchSchemas";
import { searchService } from "@/services/searchService";

export async function GET(
  request: Request,
  context: { params: Promise<{ workspaceId: string }> }
) {
  try {
    const { workspaceId } = await context.params;
    const workspaceContext = await requireWorkspaceContext(workspaceId);
    const { searchParams } = new URL(request.url);
    const input = searchMessagesSchema.parse({
      query: searchParams.get("query"),
      limit: searchParams.get("limit") ?? undefined
    });
    const results = await searchService.searchMessages(workspaceContext, input);

    return ok({ results });
  } catch (error) {
    return handleRouteError(error);
  }
}
