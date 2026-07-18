/**
 * What this file does: Accepts a basic file upload and stores attachment metadata under workspace ownership.
 * What calls it: `src/hooks/useUploadAttachment.ts`.
 * What it calls: Workspace context resolution and `src/services/attachmentService.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Reading file uploads before authenticating the workspace, which wastes resources and leaks behavior to unauthorized callers.
 */
import { ok } from "@/lib/http";
import { handleRouteError } from "@/lib/routeHandler";
import { requireWorkspaceContext } from "@/lib/tenancy/workspaceContext";
import { AppError } from "@/lib/errors";
import { attachmentService } from "@/services/attachmentService";

export async function POST(
  request: Request,
  context: { params: Promise<{ workspaceId: string }> }
) {
  try {
    const { workspaceId } = await context.params;
    const workspaceContext = await requireWorkspaceContext(workspaceId);
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      throw new AppError("A file upload is required", 400);
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const attachment = await attachmentService.upload(workspaceContext, {
      fileName: file.name,
      contentType: file.type || "application/octet-stream",
      bytes
    });

    return ok({ attachment }, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}
