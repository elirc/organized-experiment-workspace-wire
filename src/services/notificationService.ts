/**
 * What this file does: Exposes unread notifications for the active workspace membership.
 * What calls it: `src/app/api/workspaces/[workspaceId]/notifications/route.ts`.
 * What it calls: `src/repositories/notificationRepository.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Returning notifications for the user globally instead of scoping to the current workspace membership.
 */
import { notificationRepository } from "@/repositories/notificationRepository";
import type { WorkspaceContext } from "@/types/auth";

export const notificationService = {
  listUnread(context: WorkspaceContext) {
    // ⚠️ SENIOR NOTE: Notifications are membership-scoped because unread state can differ across workspaces for the same user.
    return notificationRepository.listUnreadForMember({
      workspaceId: context.workspaceId,
      membershipId: context.membershipId
    });
  }
};
