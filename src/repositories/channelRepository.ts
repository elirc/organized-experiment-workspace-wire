/**
 * What this file does: Persists and reads channels plus channel-specific membership records.
 * What calls it: `src/services/channelService.ts` and `src/services/searchService.ts`.
 * What it calls: `src/lib/db.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Looking up a channel by `id` alone and trusting that a later layer remembered to verify the workspace.
 */
import type { ChannelVisibility } from "@prisma/client";

import { db } from "@/lib/db";
import type { RepositoryClient } from "@/repositories/repositoryTypes";

const defaultClient = db;

export const channelRepository = {
  createChannel(
    input: {
      workspaceId: string;
      createdById: string;
      name: string;
      description?: string;
      visibility: ChannelVisibility;
    },
    client: RepositoryClient = defaultClient
  ) {
    return client.channel.create({
      data: input
    });
  },

  addChannelMembers(
    input: {
      workspaceId: string;
      channelId: string;
      members: Array<{ userId: string; role: "MODERATOR" | "MEMBER" }>;
    },
    client: RepositoryClient = defaultClient
  ) {
    return client.channelMembership.createMany({
      data: input.members.map((member) => ({
        workspaceId: input.workspaceId,
        channelId: input.channelId,
        userId: member.userId,
        role: member.role
      })),
      skipDuplicates: true
    });
  },

  listAccessibleChannels(
    input: {
      workspaceId: string;
      userId: string;
      workspaceRole: "OWNER" | "ADMIN" | "MEMBER" | "GUEST";
    },
    client: RepositoryClient = defaultClient
  ) {
    return client.channel.findMany({
      where: {
        workspaceId: input.workspaceId,
        OR: [
          ...(input.workspaceRole === "OWNER" || input.workspaceRole === "ADMIN"
            ? [{ workspaceId: input.workspaceId }]
            : []),
          { visibility: "PUBLIC" },
          {
            memberships: {
              some: {
                workspaceId: input.workspaceId,
                userId: input.userId
              }
            }
          }
        ]
      },
      include: {
        memberships: {
          where: {
            workspaceId: input.workspaceId,
            userId: input.userId
          }
        }
      },
      orderBy: {
        name: "asc"
      }
    });
  },

  findById(
    input: { workspaceId: string; channelId: string; userId?: string },
    client: RepositoryClient = defaultClient
  ) {
    return client.channel.findFirst({
      where: {
        // ⚠️ SENIOR NOTE: `workspaceId` stays in the predicate even though `id` is unique because tenant-owned IDs often end up exposed in URLs and logs.
        id: input.channelId,
        workspaceId: input.workspaceId
      },
      include: {
        memberships: input.userId
          ? {
              where: {
                workspaceId: input.workspaceId,
                userId: input.userId
              }
            }
          : true
      }
    });
  }
};
