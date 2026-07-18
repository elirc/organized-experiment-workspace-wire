/**
 * What this file does: Provides an in-process event bus so services can fan out durable sync events to websocket clients.
 * What calls it: Service-layer write operations and `src/lib/realtime/socketServer.ts`.
 * What it calls: Node's `EventEmitter`.
 * One thing a junior engineer would likely get wrong when writing something similar: Letting service code import the websocket server directly and hard-coupling business logic to transport details.
 */
import { EventEmitter } from "node:events";

type WorkspaceRealtimeEvent = {
  workspaceId: string;
  cursor: number;
  type: string;
  entityId: string;
  payload: unknown;
};

const bus = new EventEmitter();

export function publishWorkspaceRealtimeEvent(event: WorkspaceRealtimeEvent) {
  // ⚠️ SENIOR NOTE: This in-process bus is fine for a learning build, but a multi-instance deployment would need Redis, NATS, or another shared fanout layer.
  bus.emit("workspace-event", event);
}

export function subscribeToWorkspaceRealtimeEvents(
  listener: (event: WorkspaceRealtimeEvent) => void
) {
  bus.on("workspace-event", listener);

  return () => {
    bus.off("workspace-event", listener);
  };
}
