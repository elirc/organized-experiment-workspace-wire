/**
 * What this file does: Names the websocket events shared between clients and the realtime gateway.
 * What calls it: `src/lib/realtime/socketServer.ts` and client hooks.
 * What it calls: Nothing.
 * One thing a junior engineer would likely get wrong when writing something similar: Hardcoding event names in multiple files until one typo breaks half the realtime features.
 */
export const realtimeEvents = {
  subscribeWorkspace: "workspace:subscribe",
  syncEvent: "workspace:sync-event",
  presenceUpdated: "presence:updated",
  typingUpdated: "typing:updated",
  disconnected: "workspace:disconnected"
} as const;
