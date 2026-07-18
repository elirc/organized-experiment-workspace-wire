/**
 * What this file does: Resolves the authenticated user into a workspace-scoped membership context.
 * What calls it: Protected route handlers in `src/app/api/workspaces/...`.
 * What it calls: `src/lib/auth/session.ts`, `src/repositories/workspaceRepository.ts`, and `src/lib/errors.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Checking that a user is logged in but forgetting to verify they belong to the specific workspace in the URL.
 */
import { AuthorizationError, NotFoundError } from "@/lib/errors";
import { requireAppSession } from "@/lib/auth/session";
import { workspaceRepository } from "@/repositories/workspaceRepository";
import type { WorkspaceContext } from "@/types/auth";

export async function requireWorkspaceContext(workspaceId: string): Promise<WorkspaceContext> {
  const session = await requireAppSession();
  const membership = await workspaceRepository.findMembershipByWorkspaceAndUser({
    workspaceId,
    userId: session.user.id
  });

  // ⚠️ SENIOR NOTE: This is the tenant boundary. If we skip it, any logged-in user could probe another workspace by guessing IDs.
  if (!membership) {
    throw new AuthorizationError("You are not a member of this workspace");
  }

  if (!membership.workspace) {
    throw new NotFoundError("Workspace not found");
  }

  return {
    workspaceId,
    membershipId: membership.id,
    userId: membership.userId,
    role: membership.role
  };
}
