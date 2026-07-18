/**
 * What this file does: Server-renders the workspace shell around a selected direct-message conversation.
 * What calls it: Next.js router when a user opens a DM URL.
 * What it calls: `src/lib/tenancy/workspaceContext.ts`, `src/services/workspaceService.ts`, and `src/services/directMessageService.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Treating the conversation ID as inherently private and forgetting it still needs authorization.
 */
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { requireWorkspaceContext } from "@/lib/tenancy/workspaceContext";
import { directMessageService } from "@/services/directMessageService";
import { workspaceService } from "@/services/workspaceService";

export default async function DirectMessagePage({
  params
}: {
  params: Promise<{ workspaceId: string; conversationId: string }>;
}) {
  const { workspaceId, conversationId } = await params;
  const workspaceContext = await requireWorkspaceContext(workspaceId);
  const [shell, messages] = await Promise.all([
    workspaceService.getWorkspaceShell(workspaceContext),
    directMessageService.listMessages(workspaceContext, conversationId)
  ]);

  const conversation = shell.conversations.find((entry) => entry.id === conversationId);

  return (
    <WorkspaceShell
      workspaceId={workspaceId}
      title={
        conversation
          ? conversation.participants
              .map((participant) => participant.membership.user.displayName)
              .join(", ")
          : "Direct message"
      }
      subtitle="Private conversation with durable sync and read tracking"
      channels={shell.channels}
      conversations={shell.conversations}
      selectedConversationId={conversationId}
      initialMessages={messages}
    />
  );
}
