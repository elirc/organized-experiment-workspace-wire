/**
 * What this file does: Centralizes workspace and channel authorization decisions in named, testable functions.
 * What calls it: `src/lib/tenancy/workspaceContext.ts`, `src/services/channelService.ts`, and `src/services/messageService.ts`.
 * What it calls: Pure role/visibility checks only.
 * One thing a junior engineer would likely get wrong when writing something similar: Sprinkling conditional role checks directly into UI components and route handlers until no one can audit who is allowed to do what.
 */
import type { ChannelRole, ChannelVisibility, WorkspaceRole } from "@prisma/client";

export function canCreateChannel(role: WorkspaceRole) {
  return role === "OWNER" || role === "ADMIN" || role === "MEMBER";
}

export function canManageWorkspace(role: WorkspaceRole) {
  return role === "OWNER" || role === "ADMIN";
}

export function canPostMessage(role: WorkspaceRole) {
  return role !== "GUEST";
}

export function canAccessChannel(options: {
  workspaceRole: WorkspaceRole;
  visibility: ChannelVisibility;
  hasChannelMembership: boolean;
}) {
  // ⚠️ SENIOR NOTE: Private-channel access must remain a positive allow-list check; "not explicitly denied" logic tends to leak data over time.
  if (options.visibility === "PUBLIC") {
    return true;
  }

  return options.hasChannelMembership || canManageWorkspace(options.workspaceRole);
}

export function canModerateChannel(options: {
  workspaceRole: WorkspaceRole;
  channelRole: ChannelRole | null;
}) {
  return (
    canManageWorkspace(options.workspaceRole) ||
    options.channelRole === "MODERATOR"
  );
}
