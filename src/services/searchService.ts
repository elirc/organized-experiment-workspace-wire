/**
 * What this file does: Searches only the messages the current member is actually allowed to see.
 * What calls it: `src/app/api/workspaces/[workspaceId]/search/route.ts`.
 * What it calls: Channel, direct-conversation, and message repositories.
 * One thing a junior engineer would likely get wrong when writing something similar: Searching the entire workspace message table and filtering the results in memory after the database already returned private data.
 */
import { channelRepository } from "@/repositories/channelRepository";
import { directConversationRepository } from "@/repositories/directConversationRepository";
import { messageRepository } from "@/repositories/messageRepository";
import type { WorkspaceContext } from "@/types/auth";

export const searchService = {
  async searchMessages(context: WorkspaceContext, input: { query: string; limit: number }) {
    const [channels, conversations] = await Promise.all([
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

    // ⚠️ SENIOR NOTE: Search computes the caller's accessible containers first so the repository never receives a "search everything, filter later" request.
    return messageRepository.searchMessages({
      workspaceId: context.workspaceId,
      accessibleChannelIds: channels.map((channel) => channel.id),
      userConversationIds: conversations.map((conversation) => conversation.id),
      query: input.query,
      limit: input.limit
    });
  }
};
