/**
 * What this file does: Stores mention/thread notifications and unread inbox queries.
 * What calls it: `src/services/notificationService.ts` and `src/services/messageService.ts`.
 * What it calls: `src/lib/db.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Calculating notifications entirely on the fly and making unread checks slower as data grows.
 */
import type { NotificationType } from "@prisma/client";

import { db } from "@/lib/db";
import type { RepositoryClient } from "@/repositories/repositoryTypes";

const defaultClient = db;

export const notificationRepository = {
  createMany(
    input: {
      workspaceId: string;
      messageId: string;
      notifications: Array<{ recipientMembershipId: string; type: NotificationType }>;
    },
    client: RepositoryClient = defaultClient
  ) {
    if (input.notifications.length === 0) {
      return Promise.resolve({ count: 0 });
    }

    return client.notification.createMany({
      data: input.notifications.map((notification) => ({
        workspaceId: input.workspaceId,
        messageId: input.messageId,
        recipientMembershipId: notification.recipientMembershipId,
        type: notification.type
      }))
    });
  },

  listUnreadForMember(
    input: { workspaceId: string; membershipId: string },
    client: RepositoryClient = defaultClient
  ) {
    return client.notification.findMany({
      where: {
        workspaceId: input.workspaceId,
        recipientMembershipId: input.membershipId,
        // ⚠️ SENIOR NOTE: Unread queries must stay membership-scoped, not user-scoped, or cross-workspace inbox state gets mixed together.
        isRead: false
      },
      include: {
        message: true
      },
      orderBy: {
        createdAt: "desc"
      },
      take: 50
    });
  }
};
