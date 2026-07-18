/**
 * What this file does: Owns workspace and membership reads that establish tenant context.
 * What calls it: `src/lib/tenancy/workspaceContext.ts`, `src/services/workspaceService.ts`, and page loaders.
 * What it calls: `src/lib/db.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Loading a workspace by ID without joining the caller's membership, which leaks tenant metadata before authorization is checked.
 */
import type { RepositoryClient } from "@/repositories/repositoryTypes";
import { db } from "@/lib/db";

const defaultClient = db;

export const workspaceRepository = {
  findMembershipByWorkspaceAndUser(
    input: { workspaceId: string; userId: string },
    client: RepositoryClient = defaultClient
  ) {
    return client.workspaceMembership.findUnique({
      // ⚠️ SENIOR NOTE: Tenant scoping starts here: membership is unique per workspace+user, so callers cannot "discover" another workspace through a global membership lookup.
      where: {
        workspaceId_userId: {
          workspaceId: input.workspaceId,
          userId: input.userId
        }
      },
      include: {
        workspace: true,
        user: true
      }
    });
  },

  listForUser(userId: string, client: RepositoryClient = defaultClient) {
    return client.workspaceMembership.findMany({
      where: {
        userId
      },
      include: {
        workspace: true
      },
      orderBy: {
        joinedAt: "asc"
      }
    });
  },

  listWorkspaceMembers(workspaceId: string, client: RepositoryClient = defaultClient) {
    return client.workspaceMembership.findMany({
      where: {
        // ⚠️ SENIOR NOTE: Tenant filter is mandatory on every workspace-owned query, even if the caller already passed membership checks.
        workspaceId
      },
      include: {
        user: true
      },
      orderBy: {
        user: {
          displayName: "asc"
        }
      }
    });
  }
};
