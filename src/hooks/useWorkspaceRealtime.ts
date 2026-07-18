"use client";

/**
 * What this file does: Connects the browser to the websocket gateway and falls back to REST sync after reconnect.
 * What calls it: `src/components/layout/workspace-shell.tsx`.
 * What it calls: `socket.io-client`, `src/lib/realtime/events.ts`, and the sync endpoint.
 * One thing a junior engineer would likely get wrong when writing something similar: Treating the socket stream as the source of truth and forgetting to replay missed events after the tab sleeps.
 */
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { useQueryClient } from "@tanstack/react-query";

import { realtimeEvents } from "@/lib/realtime/events";
import { apiFetch } from "@/lib/fetcher";

type SyncPayload = {
  latestCursor: number;
};

type PresenceEntry = {
  membershipId: string;
  status: "online" | "away";
  typingChannelId?: string | null;
  typingConversationId?: string | null;
};

export function useWorkspaceRealtime(
  workspaceId: string,
  options?: { selectedChannelId?: string; selectedConversationId?: string }
) {
  const queryClient = useQueryClient();
  const socketRef = useRef<Socket | null>(null);
  const cursorRef = useRef(0);
  const [isConnected, setIsConnected] = useState(false);
  const [presence, setPresence] = useState<Record<string, PresenceEntry>>({});

  const refreshWorkspaceQueries = useEffectEvent(async () => {
    const sync = await apiFetch<SyncPayload>(
      `/api/workspaces/${workspaceId}/sync?after=${cursorRef.current}&limit=100`
    );

    cursorRef.current = sync.latestCursor;

    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["channel-messages", workspaceId] }),
      queryClient.invalidateQueries({ queryKey: ["direct-messages", workspaceId] }),
      queryClient.invalidateQueries({ queryKey: ["notifications", workspaceId] })
    ]);
  });

  const refreshPresence = useEffectEvent(async () => {
    const snapshot = await apiFetch<{
      presence: PresenceEntry[];
    }>(`/api/workspaces/${workspaceId}/presence`);

    setPresence(
      Object.fromEntries(snapshot.presence.map((entry) => [entry.membershipId, entry]))
    );
  });

  useEffect(() => {
    const socket = io({
      path: "/api/socket",
      withCredentials: true
    });

    socketRef.current = socket;

    socket.on("connect", () => {
      setIsConnected(true);
      socket.emit(realtimeEvents.subscribeWorkspace, workspaceId);
      void refreshWorkspaceQueries();
      void refreshPresence();
    });

    socket.on(realtimeEvents.syncEvent, (payload: { cursor: number; type: string }) => {
      cursorRef.current = Math.max(cursorRef.current, payload.cursor);
      void refreshWorkspaceQueries();

      if (payload.type === "PRESENCE_CHANGED" || payload.type === "TYPING_CHANGED") {
        void refreshPresence();
      }
    });

    socket.on("disconnect", () => {
      setIsConnected(false);
    });

    socket.on(
      realtimeEvents.presenceUpdated,
      (payload: { membershipId: string; presence: PresenceEntry }) => {
        setPresence((current) => ({
          ...current,
          [payload.membershipId]: {
            membershipId: payload.membershipId,
            ...payload.presence
          }
        }));
      }
    );

    socket.on(
      realtimeEvents.typingUpdated,
      (payload: { membershipId: string; presence: PresenceEntry }) => {
        setPresence((current) => ({
          ...current,
          [payload.membershipId]: {
            membershipId: payload.membershipId,
            ...payload.presence
          }
        }));
      }
    );

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [refreshWorkspaceQueries, workspaceId]);

  return {
    isConnected,
    onlineCount: Object.values(presence).filter((entry) => entry.status === "online").length,
    typingMembershipIds: Object.values(presence)
      .filter(
        (entry) =>
          entry.typingChannelId === options?.selectedChannelId ||
          entry.typingConversationId === options?.selectedConversationId
      )
      .map((entry) => entry.membershipId),
    setTyping(payload: { channelId?: string; conversationId?: string; isTyping: boolean }) {
      socketRef.current?.emit("typing:update", {
        workspaceId,
        ...payload
      });
    }
  };
}
