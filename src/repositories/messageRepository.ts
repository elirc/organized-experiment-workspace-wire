/**
 * What this file does: Reads and writes channel, thread, and direct-message records with explicit workspace scoping.
 * What calls it: `src/services/messageService.ts`, `src/services/directMessageService.ts`, and `src/services/searchService.ts`.
 * What it calls: `src/lib/db.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Reusing the same query for both channels and DMs without encoding which visibility boundary applies.
 */
import type { Prisma } from "@prisma/client";

import { db } from "@/lib/db";
import type { RepositoryClient } from "@/repositories/repositoryTypes";

const defaultClient = db;

const messageInclude = {
  authorMembership: {
    include: {
      user: true
    }
  },
  attachments: true
} satisfies Prisma.MessageInclude;

export const messageRepository = {
  listChannelMessages(
    input: { workspaceId: string; channelId: string; limit: number },
    client: RepositoryClient = defaultClient
  ) {
    return client.message.findMany({
      where: {
        workspaceId: input.workspaceId,
        channelId: input.channelId,
        parentMessageId: null
      },
      include: messageInclude,
      orderBy: {
        createdAt: "desc"
      },
      take: input.limit
    });
  },

  listThreadReplies(
    input: { workspaceId: string; parentMessageId: string },
    client: RepositoryClient = defaultClient
  ) {
    return client.message.findMany({
      where: {
        workspaceId: input.workspaceId,
        parentMessageId: input.parentMessageId
      },
      include: messageInclude,
      orderBy: {
        createdAt: "asc"
      }
    });
  },

  listDirectMessages(
    input: { workspaceId: string; conversationId: string; limit: number },
    client: RepositoryClient = defaultClient
  ) {
    return client.message.findMany({
      where: {
        workspaceId: input.workspaceId,
        directConversationId: input.conversationId
      },
      include: messageInclude,
      orderBy: {
        createdAt: "desc"
      },
      take: input.limit
    });
  },

  findById(
    input: { workspaceId: string; messageId: string },
    client: RepositoryClient = defaultClient
  ) {
    return client.message.findFirst({
      where: {
        id: input.messageId,
        workspaceId: input.workspaceId
      },
      include: messageInclude
    });
  },

  createMessage(
    data: Prisma.MessageUncheckedCreateInput,
    client: RepositoryClient = defaultClient
  ) {
    return client.message.create({
      data,
      include: messageInclude
    });
  },

  incrementThreadReplyCount(
    input: { workspaceId: string; messageId: string },
    client: RepositoryClient = defaultClient
  ) {
    return client.message.updateMany({
      where: {
        id: input.messageId,
        workspaceId: input.workspaceId
      },
      data: {
        threadReplyCount: {
          increment: 1
        }
      }
    });
  },

  searchMessages(
    input: { workspaceId: string; accessibleChannelIds: string[]; userConversationIds: string[]; query: string; limit: number },
    client: RepositoryClient = defaultClient
  ) {
    return client.message.findMany({
      where: {
        workspaceId: input.workspaceId,
        deletedAt: null,
        normalizedContent: {
          contains: input.query.toLowerCase()
        },
        OR: [
          // ⚠️ SENIOR NOTE: Search authorization belongs in the SQL predicate; filtering after fetch would already have leaked the private rows.
          {
            channelId: {
              in: input.accessibleChannelIds.length > 0 ? input.accessibleChannelIds : ["__none__"]
            }
          },
          {
            directConversationId: {
              in: input.userConversationIds.length > 0 ? input.userConversationIds : ["__none__"]
            }
          }
        ]
      },
      include: {
        authorMembership: {
          include: {
            user: true
          }
        },
        channel: true,
        directConversation: true
      },
      orderBy: {
        createdAt: "desc"
      },
      take: input.limit
    });
  },

  upsertChannelReadState(
    input: { workspaceId: string; channelId: string; membershipId: string; lastReadEventId: number },
    client: RepositoryClient = defaultClient
  ) {
    return client.channelReadState.upsert({
      where: {
        channelId_membershipId: {
          channelId: input.channelId,
          membershipId: input.membershipId
        }
      },
      update: {
        lastReadEventId: input.lastReadEventId
      },
      create: {
        workspaceId: input.workspaceId,
        channelId: input.channelId,
        membershipId: input.membershipId,
        lastReadEventId: input.lastReadEventId
      }
    });
  },

  upsertConversationReadState(
    input: { workspaceId: string; conversationId: string; membershipId: string; lastReadEventId: number },
    client: RepositoryClient = defaultClient
  ) {
    return client.directConversationReadState.upsert({
      where: {
        conversationId_membershipId: {
          conversationId: input.conversationId,
          membershipId: input.membershipId
        }
      },
      update: {
        lastReadEventId: input.lastReadEventId
      },
      create: {
        workspaceId: input.workspaceId,
        conversationId: input.conversationId,
        membershipId: input.membershipId,
        lastReadEventId: input.lastReadEventId
      }
    });
  }
};
