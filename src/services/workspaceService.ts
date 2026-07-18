/**
 * What this file does: Builds the authenticated workspace shell data used by pages and navigation.
 * What calls it: Workspace pages in `src/app/workspace/...`.
 * What it calls: `src/repositories/workspaceRepository.ts`, `src/repositories/channelRepository.ts`, and `src/repositories/directConversationRepository.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Letting pages stitch this data together ad hoc and duplicating access-control rules in multiple loaders.
 */
import { channelRepository } from "@/repositories/channelRepository";
import { directConversationRepository } from "@/repositories/directConversationRepository";
import { workspaceRepository } from "@/repositories/workspaceRepository";
import type { WorkspaceContext } from "@/types/auth";

export const workspaceService = {
  async getWorkspaceShell(context: WorkspaceContext) {
    const [members, channels, conversations] = await Promise.all([
      workspaceRepository.listWorkspaceMembers(context.workspaceId),
      channelRepository.listAccessibleChannels({
        workspaceId: context.workspaceId,
        userId: context.userId,
        workspaceRole: context.role
      }),
      directConversationRepository.listForUser({
        workspaceId: context.workspaceId,
        userId: context.userId
      })
    ]);

    return {
      // ⚠️ SENIOR NOTE: Building the shell in one service keeps the page layer from re-implementing access-dependent joins piecemeal.
      members,
      channels,
      conversations
    };
  }
};
