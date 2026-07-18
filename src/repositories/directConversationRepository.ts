/**
 * What this file does: Reads direct-message conversations and participant membership scoped to a workspace.
 * What calls it: `src/services/directMessageService.ts`.
 * What it calls: `src/lib/db.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Verifying conversation participants but forgetting to scope that verification back to the workspace.
 */
import { db } from "@/lib/db";
import type { RepositoryClient } from "@/repositories/repositoryTypes";

const defaultClient = db;

export const directConversationRepository = {
  findByIdForUser(
    input: { workspaceId: string; conversationId: string; userId: string },
    client: RepositoryClient = defaultClient
  ) {
    return client.directConversation.findFirst({
      where: {
        id: input.conversationId,
        workspaceId: input.workspaceId,
        participants: {
          // ⚠️ SENIOR NOTE: Conversation participation is the DM-specific authorization boundary; workspace membership alone is insufficient.
          some: {
            workspaceId: input.workspaceId,
            userId: input.userId
          }
        }
      },
      include: {
        participants: {
          include: {
            membership: {
              include: {
                user: true
              }
            }
          }
        }
      }
    });
  },

  listForUser(
    input: { workspaceId: string; userId: string },
    client: RepositoryClient = defaultClient
  ) {
    return client.directConversation.findMany({
      where: {
        workspaceId: input.workspaceId,
        participants: {
          // ⚠️ SENIOR NOTE: Listing conversations must preserve the same participant filter as direct message reads, or the sidebar leaks DM existence.
          some: {
            workspaceId: input.workspaceId,
            userId: input.userId
          }
        }
      },
      include: {
        participants: {
          include: {
            membership: {
              include: {
                user: true
              }
            }
          }
        }
      },
      orderBy: {
        createdAt: "desc"
      }
    });
  }
};
