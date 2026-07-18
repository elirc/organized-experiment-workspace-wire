/**
 * What this file does: Owns channel-message, thread, read-state, mention, and sync side effects.
 * What calls it: Message API routes, thread routes, and tests.
 * What it calls: Channel, message, notification, audit, attachment, and sync repositories plus permission helpers.
 * One thing a junior engineer would likely get wrong when writing something similar: Creating the message row first and then performing side effects piecemeal without a transaction, which leaves unread counts and thread state inconsistent on failure.
 */
import type { NotificationType } from "@prisma/client";

import { db } from "@/lib/db";
import { AuthorizationError, ConflictError, NotFoundError } from "@/lib/errors";
import { canPostMessage } from "@/lib/permissions/policy";
import { publishWorkspaceRealtimeEvent } from "@/lib/realtime/realtimeBus";
import { attachmentRepository } from "@/repositories/attachmentRepository";
import { auditRepository } from "@/repositories/auditRepository";
import { channelRepository } from "@/repositories/channelRepository";
import { messageRepository } from "@/repositories/messageRepository";
import { notificationRepository } from "@/repositories/notificationRepository";
import { syncRepository } from "@/repositories/syncRepository";
import { workspaceRepository } from "@/repositories/workspaceRepository";
import type { WorkspaceContext } from "@/types/auth";
import { channelService } from "@/services/channelService";

const MENTION_PATTERN = /@\[(?<membershipId>c[a-z0-9]{24,})\]/g;

function normalizeContent(content: string) {
  return content.trim().toLowerCase();
}

function extractMentionMembershipIds(content: string) {
  const mentions = new Set<string>();

  for (const match of content.matchAll(MENTION_PATTERN)) {
    const membershipId = match.groups?.membershipId;

    if (membershipId) {
      mentions.add(membershipId);
    }
  }

  return Array.from(mentions);
}

export const messageService = {
  async listChannelMessages(context: WorkspaceContext, channelId: string) {
    await channelService.requireChannelAccess(context, channelId);
    const rootMessages = await messageRepository.listChannelMessages({
      workspaceId: context.workspaceId,
      channelId,
      limit: 50
    });

    return rootMessages.reverse();
  },

  async listThreadReplies(context: WorkspaceContext, channelId: string, parentMessageId: string) {
    await channelService.requireChannelAccess(context, channelId);

    const parentMessage = await messageRepository.findById({
      workspaceId: context.workspaceId,
      messageId: parentMessageId
    });

    if (!parentMessage || parentMessage.channelId !== channelId) {
      throw new NotFoundError("Thread root not found");
    }

    return messageRepository.listThreadReplies({
      workspaceId: context.workspaceId,
      parentMessageId
    });
  },

  async postChannelMessage(
    context: WorkspaceContext,
    input: { channelId: string; content: string; parentMessageId?: string; attachmentIds: string[] }
  ) {
    if (!canPostMessage(context.role)) {
      throw new AuthorizationError("Guests can read but cannot post");
    }

    const channel = await channelService.requireChannelAccess(context, input.channelId);

    const result = await db.$transaction(async (tx) => {
      let threadNotificationMembershipId: string | null = null;

      if (input.parentMessageId) {
        const parentMessage = await messageRepository.findById(
          {
            workspaceId: context.workspaceId,
            messageId: input.parentMessageId
          },
          tx
        );

        if (!parentMessage || parentMessage.channelId !== channel.id) {
          throw new NotFoundError("Thread root not found");
        }

        // ⚠️ SENIOR NOTE: Slack-like threads are rooted at a top-level message. Allowing replies to replies creates unbounded tree complexity across search, unread counts, and permissions.
        if (parentMessage.parentMessageId) {
          throw new ConflictError("Replies must target the top-level thread message");
        }

        threadNotificationMembershipId = parentMessage.authorMembershipId;
        await messageRepository.incrementThreadReplyCount(
          {
            workspaceId: context.workspaceId,
            messageId: parentMessage.id
          },
          tx
        );
      }

      const message = await messageRepository.createMessage(
        {
          workspaceId: context.workspaceId,
          authorMembershipId: context.membershipId,
          channelId: channel.id,
          parentMessageId: input.parentMessageId,
          content: input.content.trim(),
          normalizedContent: normalizeContent(input.content)
        },
        tx
      );

      const mentionedMembershipIds = extractMentionMembershipIds(input.content).filter(
        (membershipId) => membershipId !== context.membershipId
      );

      const notifications: Array<{ recipientMembershipId: string; type: NotificationType }> =
        mentionedMembershipIds.map((membershipId) => ({
          recipientMembershipId: membershipId,
          type: "MENTION"
        }));

      if (
        threadNotificationMembershipId &&
        threadNotificationMembershipId !== context.membershipId &&
        !mentionedMembershipIds.includes(threadNotificationMembershipId)
      ) {
        notifications.push({
          recipientMembershipId: threadNotificationMembershipId,
          type: "THREAD_REPLY"
        });
      }

      const workspaceMembers = await workspaceRepository.listWorkspaceMembers(context.workspaceId, tx);
      const visibleUserIds =
        channel.visibility === "PUBLIC"
          ? new Set(workspaceMembers.map((member) => member.userId))
          : new Set(
              workspaceMembers
                .filter((member) => member.role === "OWNER" || member.role === "ADMIN")
                .map((member) => member.userId)
            );

      if (channel.visibility === "PRIVATE") {
        const fullChannel = await channelRepository.findById(
          {
            workspaceId: context.workspaceId,
            channelId: channel.id
          },
          tx
        );

        fullChannel?.memberships.forEach((membership) => {
          visibleUserIds.add(membership.userId);
        });
      }

      // ⚠️ SENIOR NOTE: Private-channel notifications must never target members who cannot open the channel, or the notification itself leaks sensitive activity.
      const validMembershipIds = new Set(
        workspaceMembers
          .filter((member) => visibleUserIds.has(member.userId))
          .map((member) => member.id)
      );

      await notificationRepository.createMany(
        {
          workspaceId: context.workspaceId,
          messageId: message.id,
          notifications: notifications.filter((notification) =>
            validMembershipIds.has(notification.recipientMembershipId)
          )
        },
        tx
      );

      const syncEvent = await syncRepository.appendEvent(
        {
          workspaceId: context.workspaceId,
          type: "MESSAGE_CREATED",
          entityId: message.id,
          payload: {
            messageId: message.id,
            channelId: channel.id,
            parentMessageId: message.parentMessageId
          }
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

        // We only attach files owned by the sender and in the same workspace to avoid cross-tenant file leakage.
        await attachmentRepository.attachToMessage(
          {
            workspaceId: context.workspaceId,
            messageId: message.id,
            attachmentIds: pendingAttachments.map((attachment) => attachment.id)
          },
          tx
        );
      }

      await auditRepository.write(
        {
          workspaceId: context.workspaceId,
          actorMembershipId: context.membershipId,
          action: "message.created",
          targetType: "message",
          targetId: message.id,
          metadata: {
            channelId: channel.id,
            parentMessageId: input.parentMessageId ?? null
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

  async markChannelRead(
    context: WorkspaceContext,
    input: { channelId: string; lastReadEventId: number }
  ) {
    await channelService.requireChannelAccess(context, input.channelId);

    const result = await db.$transaction(async (tx) => {
      const readState = await messageRepository.upsertChannelReadState(
        {
          workspaceId: context.workspaceId,
          channelId: input.channelId,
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
            channelId: input.channelId,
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
