/**
 * What this file does: Server-renders the workspace shell around a selected channel.
 * What calls it: Next.js router when a user opens a channel URL.
 * What it calls: `src/lib/tenancy/workspaceContext.ts`, `src/services/workspaceService.ts`, and `src/services/messageService.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Fetching workspace shell data in the client first and delaying the access-control check until after the page loads.
 */
import { notFound } from "next/navigation";

import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { requireWorkspaceContext } from "@/lib/tenancy/workspaceContext";
import { channelService } from "@/services/channelService";
import { messageService } from "@/services/messageService";
import { workspaceService } from "@/services/workspaceService";

export default async function ChannelPage({
  params
}: {
  params: Promise<{ workspaceId: string; channelId: string }>;
}) {
  const { workspaceId, channelId } = await params;
  const workspaceContext = await requireWorkspaceContext(workspaceId);
  const [shell, channel, messages] = await Promise.all([
    workspaceService.getWorkspaceShell(workspaceContext),
    channelService.requireChannelAccess(workspaceContext, channelId),
    messageService.listChannelMessages(workspaceContext, channelId)
  ]);

  if (!channel) {
    notFound();
  }

  return (
    <WorkspaceShell
      workspaceId={workspaceId}
      title={`#${channel.name}`}
      subtitle={channel.description ?? "Channel history and thread activity"}
      channels={shell.channels}
      conversations={shell.conversations}
      selectedChannelId={channelId}
      initialMessages={messages}
    />
  );
}
