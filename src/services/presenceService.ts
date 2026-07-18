/**
 * What this file does: Tracks ephemeral presence and typing state separately from durable message history.
 * What calls it: Presence API routes and `src/lib/realtime/socketServer.ts`.
 * What it calls: `src/repositories/syncRepository.ts` for best-effort broadcast events.
 * One thing a junior engineer would likely get wrong when writing something similar: Storing typing indicators as durable message rows and polluting history with ephemeral state.
 */
import { syncRepository } from "@/repositories/syncRepository";
import type { WorkspaceContext } from "@/types/auth";
import { publishWorkspaceRealtimeEvent } from "@/lib/realtime/realtimeBus";

type PresenceRecord = {
  status: "online" | "away";
  lastSeenAt: string;
  typingChannelId?: string | null;
  typingConversationId?: string | null;
};

const presenceStore = new Map<string, Map<string, PresenceRecord>>();

function ensureWorkspaceStore(workspaceId: string) {
  if (!presenceStore.has(workspaceId)) {
    presenceStore.set(workspaceId, new Map());
  }

  return presenceStore.get(workspaceId)!;
}

export const presenceService = {
  snapshot(workspaceId: string) {
    return Array.from(ensureWorkspaceStore(workspaceId)).map(([membershipId, presence]) => ({
      membershipId,
      ...presence
    }));
  },

  async setPresence(
    context: WorkspaceContext,
    input: { status: "online" | "away" }
  ) {
    const store = ensureWorkspaceStore(context.workspaceId);
    const nextPresence: PresenceRecord = {
      ...(store.get(context.membershipId) ?? {
        typingChannelId: null,
        typingConversationId: null
      }),
      status: input.status,
      lastSeenAt: new Date().toISOString()
    };

    // ⚠️ SENIOR NOTE: Presence is intentionally ephemeral here; persisting it like durable history creates cleanup and correctness problems fast.
    store.set(context.membershipId, nextPresence);

    const syncEvent = await syncRepository.appendEvent({
      workspaceId: context.workspaceId,
      type: "PRESENCE_CHANGED",
      entityId: context.membershipId,
      payload: nextPresence
    });

    publishWorkspaceRealtimeEvent({
      workspaceId: context.workspaceId,
      cursor: syncEvent.id,
      type: syncEvent.type,
      entityId: syncEvent.entityId,
      payload: syncEvent.payload
    });

    return nextPresence;
  },

  async setTyping(
    context: WorkspaceContext,
    input: { channelId?: string; conversationId?: string; isTyping: boolean }
  ) {
    const store = ensureWorkspaceStore(context.workspaceId);
    const previous = store.get(context.membershipId) ?? {
      status: "online",
      lastSeenAt: new Date().toISOString(),
      typingChannelId: null,
      typingConversationId: null
    };

    // ⚠️ SENIOR NOTE: Typing indicators should be cheap to overwrite and expire; they are not durable product data.
    const nextPresence: PresenceRecord = {
      ...previous,
      typingChannelId: input.isTyping ? input.channelId ?? null : null,
      typingConversationId: input.isTyping ? input.conversationId ?? null : null
    };

    store.set(context.membershipId, nextPresence);

    const syncEvent = await syncRepository.appendEvent({
      workspaceId: context.workspaceId,
      type: "TYPING_CHANGED",
      entityId: context.membershipId,
      payload: nextPresence
    });

    publishWorkspaceRealtimeEvent({
      workspaceId: context.workspaceId,
      cursor: syncEvent.id,
      type: syncEvent.type,
      entityId: syncEvent.entityId,
      payload: syncEvent.payload
    });

    return nextPresence;
  }
};
