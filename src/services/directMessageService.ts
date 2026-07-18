/**
 * What this file does: Applies participant checks and sync side effects for direct-message conversations.
 * What calls it: `src/app/api/workspaces/[workspaceId]/dms/[conversationId]/messages/route.ts`.
 * What it calls: Direct-conversation, message, and sync repositories plus permission helpers.
 * One thing a junior engineer would likely get wrong when writing something similar: Checking that the user is in the workspace but not that they belong to the specific DM conversation.
 */
import { db } from "@/lib/db";
import { AuthorizationError, NotFoundError } from "@/lib/errors";
import { canPostMessage } from "@/lib/permissions/policy";
import { publishWorkspaceRealtimeEvent } from "@/lib/realtime/realtimeBus";
import { attachmentRepository } from "@/repositories/attachmentRepository";
import { directConversationRepository } from "@/repositories/directConversationRepository";
import { messageRepository } from "@/repositories/messageRepository";
import { syncRepository } from "@/repositories/syncRepository";
import type { WorkspaceContext } from "@/types/auth";

function normalizeContent(content: string) {
  return content.trim().toLowerCase();
}

export const directMessageService = {
  async listMessages(context: WorkspaceContext, conversationId: string) {
    const conversation = await directConversationRepository.findByIdForUser({
      workspaceId: context.workspaceId,
      conversationId,
      userId: context.userId
    });

    if (!conversation) {
      throw new NotFoundError("Conversation not found");
    }

    const messages = await messageRepository.listDirectMessages({
      workspaceId: context.workspaceId,
      conversationId,
      limit: 50
    });

    return messages.reverse();
  },

  async postMessage(
    context: WorkspaceContext,
    input: { conversationId: string; content: string; attachmentIds: string[] }
  ) {
    if (!canPostMessage(context.role)) {
      throw new AuthorizationError("Guests can read but cannot post");
    }

    const conversation = await directConversationRepository.findByIdForUser({
      workspaceId: context.workspaceId,
      conversationId: input.conversationId,
      userId: context.userId
    });

    if (!conversation) {
      throw new NotFoundError("Conversation not found");
    }

    const result = await db.$transaction(async (tx) => {
      const message = await messageRepository.createMessage(
        {
          workspaceId: context.workspaceId,
          authorMembershipId: context.membershipId,
          directConversationId: input.conversationId,
          content: input.content.trim(),
          normalizedContent: normalizeContent(input.content)
        },
        tx
      );

      if (input.attachmentIds.length > 0) {
        const pendingAttachments = await attachmentRepository.findPendingByIds(
          {
            workspaceId: context.workspaceId,
            attachmentIds: input.attachmentIds,
            uploadedByMembershipId: context.membershipId
          },
          tx
        );

        await attachmentRepository.attachToMessage(
          {
            workspaceId: context.workspaceId,
            messageId: message.id,
            attachmentIds: pendingAttachments.map((attachment) => attachment.id)
          },
          tx
        );
      }

      const syncEvent = await syncRepository.appendEvent(
        {
          workspaceId: context.workspaceId,
          type: "MESSAGE_CREATED",
          entityId: message.id,
          payload: {
            messageId: message.id,
            directConversationId: input.conversationId
          }
        },
        tx
      );

      return { message, syncEvent };
    });

    publishWorkspaceRealtimeEvent({
      workspaceId: context.workspaceId,
      cursor: result.syncEvent.id,
      type: result.syncEvent.type,
      entityId: result.syncEvent.entityId,
      payload: result.syncEvent.payload
    });

    return result.message;
  },

  async markConversationRead(
    context: WorkspaceContext,
    input: { conversationId: string; lastReadEventId: number }
  ) {
    const conversation = await directConversationRepository.findByIdForUser({
      workspaceId: context.workspaceId,
      conversationId: input.conversationId,
      userId: context.userId
    });

    if (!conversation) {
      throw new NotFoundError("Conversation not found");
    }

    const result = await db.$transaction(async (tx) => {
      const readState = await messageRepository.upsertConversationReadState(
        {
          workspaceId: context.workspaceId,
          conversationId: input.conversationId,
          membershipId: context.membershipId,
          lastReadEventId: input.lastReadEventId
        },
        tx
      );

      const syncEvent = await syncRepository.appendEvent(
        {
          workspaceId: context.workspaceId,
          type: "READ_STATE_UPDATED",
          entityId: context.membershipId,
          payload: {
            conversationId: input.conversationId,
            lastReadEventId: input.lastReadEventId
          }
        },
        tx
      );

      return { readState, syncEvent };
    });

    publishWorkspaceRealtimeEvent({
      workspaceId: context.workspaceId,
      cursor: result.syncEvent.id,
      type: result.syncEvent.type,
      entityId: result.syncEvent.entityId,
      payload: result.syncEvent.payload
    });

    return result.readState;
  }
};
