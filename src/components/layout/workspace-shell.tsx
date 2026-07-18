"use client";

/**
 * What this file does: Composes the workspace sidebar, message area, notifications, search, and realtime wiring.
 * What calls it: Workspace route pages in `src/app/workspace/...`.
 * What it calls: Client hooks for messages, notifications, channels, and realtime sync.
 * One thing a junior engineer would likely get wrong when writing something similar: Letting this component start making permission decisions instead of treating it as a rendering layer over already-authorized data.
 */
import Link from "next/link";

import { MessageComposer } from "@/components/chat/message-composer";
import { MessageList } from "@/components/chat/message-list";
import { SearchPanel } from "@/components/chat/search-panel";
import { useChannelMessages, useSendChannelMessage } from "@/hooks/useChannelMessages";
import { useDirectMessages, useSendDirectMessage } from "@/hooks/useDirectMessages";
import { useNotifications } from "@/hooks/useNotifications";
import { useWorkspaceRealtime } from "@/hooks/useWorkspaceRealtime";

type SidebarChannel = {
  id: string;
  name: string;
};

type SidebarConversation = {
  id: string;
  participants: Array<{
    membership: {
      user: {
        displayName: string;
      };
    };
  }>;
};

export function WorkspaceShell(props: {
  workspaceId: string;
  title: string;
  subtitle: string;
  channels: SidebarChannel[];
  conversations: SidebarConversation[];
  selectedChannelId?: string;
  selectedConversationId?: string;
  initialMessages: Array<any>;
}) {
  const notifications = useNotifications(props.workspaceId);
  const realtime = useWorkspaceRealtime(props.workspaceId, {
    selectedChannelId: props.selectedChannelId,
    selectedConversationId: props.selectedConversationId
  });
  const channelMessages = useChannelMessages(
    props.workspaceId,
    props.selectedChannelId ?? ""
  );
  const sendChannelMessage = useSendChannelMessage(
    props.workspaceId,
    props.selectedChannelId ?? ""
  );
  const directMessages = useDirectMessages(
    props.workspaceId,
    props.selectedConversationId ?? ""
  );
  const sendDirectMessage = useSendDirectMessage(
    props.workspaceId,
    props.selectedConversationId ?? ""
  );

  const renderedMessages = props.selectedChannelId
    ? (channelMessages.data?.messages as Array<any> | undefined) ?? props.initialMessages
    : (directMessages.data?.messages as Array<any> | undefined) ?? props.initialMessages;

  return (
    <div className="grid min-h-screen grid-cols-1 gap-6 p-6 lg:grid-cols-[280px_minmax(0,1fr)_320px]">
      <aside className="rounded-[2rem] bg-ink p-5 text-stone-100 shadow-panel">
        <div className="mb-6">
          <p className="text-xs uppercase tracking-[0.2em] text-amber-200">Realtime workspace</p>
          <h1 className="mt-2 text-2xl font-semibold">{props.title}</h1>
          <p className="mt-2 text-sm text-stone-300">{props.subtitle}</p>
          <p className="mt-3 text-xs uppercase tracking-[0.18em] text-emerald-300">
            Socket {realtime.isConnected ? "connected" : "recovering"}
          </p>
          <p className="mt-2 text-sm text-stone-300">{realtime.onlineCount} members online</p>
          {realtime.typingMembershipIds.length > 0 ? (
            <p className="mt-2 text-sm text-amber-200">
              {realtime.typingMembershipIds.length} member(s) typing right now
            </p>
          ) : null}
        </div>

        <div className="space-y-6">
          <section>
            <h2 className="mb-2 text-xs uppercase tracking-[0.18em] text-stone-400">Channels</h2>
            <div className="space-y-2">
              {props.channels.map((channel) => (
                <Link
                  key={channel.id}
                  href={`/workspace/${props.workspaceId}/channel/${channel.id}`}
                  className="block rounded-2xl px-3 py-2 hover:bg-white/10"
                >
                  #{channel.name}
                </Link>
              ))}
            </div>
          </section>

          <section>
            <h2 className="mb-2 text-xs uppercase tracking-[0.18em] text-stone-400">Direct messages</h2>
            <div className="space-y-2">
              {props.conversations.map((conversation) => (
                <Link
                  key={conversation.id}
                  href={`/workspace/${props.workspaceId}/dm/${conversation.id}`}
                  className="block rounded-2xl px-3 py-2 hover:bg-white/10"
                >
                  {conversation.participants
                    .map((participant) => participant.membership.user.displayName)
                    .join(", ")}
                </Link>
              ))}
            </div>
          </section>
        </div>
      </aside>

      <main className="space-y-6">
        <MessageList title={props.title} messages={renderedMessages} />
        <MessageComposer
          workspaceId={props.workspaceId}
          onTyping={(isTyping) =>
            realtime.setTyping({
              isTyping,
              channelId: props.selectedChannelId,
              conversationId: props.selectedConversationId
            })
          }
          onSend={(input) =>
            props.selectedChannelId
              ? sendChannelMessage.mutateAsync(input).then(() => undefined)
              : sendDirectMessage.mutateAsync(input).then(() => undefined)
          }
        />
      </main>

      <aside className="space-y-6">
        <SearchPanel workspaceId={props.workspaceId} />

        <section className="rounded-3xl bg-white/80 p-5 shadow-panel">
          <h2 className="text-lg font-semibold text-ink">Unread notifications</h2>
          <div className="mt-4 space-y-3">
            {notifications.data?.notifications?.map((notification, index) => (
              <article key={String(notification.id ?? index)} className="rounded-2xl border border-stone-200 p-3">
                <p className="text-sm text-ink">{String(notification.type ?? "Notification")}</p>
              </article>
            )) ?? null}
          </div>
        </section>
      </aside>
    </div>
  );
}
