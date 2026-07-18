/**
 * What this file does: Applies authorization and audit rules around channel creation and channel access.
 * What calls it: `src/app/api/workspaces/[workspaceId]/channels/route.ts` and workspace page loaders.
 * What it calls: `src/repositories/channelRepository.ts`, `src/repositories/auditRepository.ts`, and `src/lib/permissions/policy.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Checking only a workspace role and forgetting that private channels need an additional membership boundary.
 */
import { db } from "@/lib/db";
import { AuthorizationError, NotFoundError } from "@/lib/errors";
import { canAccessChannel, canCreateChannel } from "@/lib/permissions/policy";
import { publishWorkspaceRealtimeEvent } from "@/lib/realtime/realtimeBus";
import { auditRepository } from "@/repositories/auditRepository";
import { channelRepository } from "@/repositories/channelRepository";
import { syncRepository } from "@/repositories/syncRepository";
import { workspaceRepository } from "@/repositories/workspaceRepository";
import type { WorkspaceContext } from "@/types/auth";

export const channelService = {
  async listChannels(context: WorkspaceContext) {
    return channelRepository.listAccessibleChannels({
      workspaceId: context.workspaceId,
      userId: context.userId,
      workspaceRole: context.role
    });
  },

  async createChannel(
    context: WorkspaceContext,
    input: {
      name: string;
      description?: string;
      visibility: "PUBLIC" | "PRIVATE";
      initialMemberIds: string[];
    }
  ) {
    if (!canCreateChannel(context.role)) {
      throw new AuthorizationError("Your role cannot create channels");
    }

    const result = await db.$transaction(async (tx) => {
      const members = await workspaceRepository.listWorkspaceMembers(context.workspaceId, tx);
      const memberSet = new Set(members.map((member) => member.userId));

      const requestedMembers = input.initialMemberIds.filter((userId) => memberSet.has(userId));
      const channel = await channelRepository.createChannel(
        {
          workspaceId: context.workspaceId,
          createdById: context.membershipId,
          name: input.name,
          description: input.description,
          visibility: input.visibility
        },
        tx
      );

      const memberIdsToAdd = new Set<string>(requestedMembers);
      memberIdsToAdd.add(context.userId);

      if (input.visibility === "PRIVATE" || memberIdsToAdd.size > 0) {
        await channelRepository.addChannelMembers(
          {
            workspaceId: context.workspaceId,
            channelId: channel.id,
            members: Array.from(memberIdsToAdd).map((userId) => ({
              userId,
              role: userId === context.userId ? "MODERATOR" : "MEMBER"
            }))
          },
          tx
        );
      }

      const syncEvent = await syncRepository.appendEvent(
        {
          workspaceId: context.workspaceId,
          type: "CHANNEL_CREATED",
          entityId: channel.id,
          payload: {
            channelId: channel.id,
            name: channel.name,
            visibility: channel.visibility
          }
        },
        tx
      );

      await auditRepository.write(
        {
          workspaceId: context.workspaceId,
          actorMembershipId: context.membershipId,
          action: "channel.created",
          targetType: "channel",
          targetId: channel.id,
          metadata: {
            visibility: channel.visibility
          }
        },
        tx
      );

      return { channel, syncEvent };
    });

    publishWorkspaceRealtimeEvent({
      workspaceId: context.workspaceId,
      cursor: result.syncEvent.id,
      type: result.syncEvent.type,
      entityId: result.syncEvent.entityId,
      payload: result.syncEvent.payload
    });

    return result.channel;
  },

  async requireChannelAccess(
    context: WorkspaceContext,
    channelId: string
  ) {
    const channel = await channelRepository.findById({
      workspaceId: context.workspaceId,
      channelId,
      userId: context.userId
    });

    if (!channel) {
      throw new NotFoundError("Channel not found");
    }

    const hasAccess = canAccessChannel({
      workspaceRole: context.role,
      visibility: channel.visibility,
      hasChannelMembership: channel.memberships.length > 0
    });

    // ⚠️ SENIOR NOTE: Private channel access must be checked against the specific channel membership, not just workspace membership.
    if (!hasAccess) {
      throw new AuthorizationError("You do not have access to this channel");
    }

    return channel;
  }
};
