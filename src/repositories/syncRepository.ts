/**
 * What this file does: Persists durable workspace event cursors used for reconnect and message sync.
 * What calls it: `src/services/messageService.ts`, `src/services/presenceService.ts`, and `src/services/syncService.ts`.
 * What it calls: `src/lib/db.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Trying to reconstruct missed events from websocket memory alone, which fails after restarts or horizontal scaling.
 */
import type { Prisma, SyncEventType } from "@prisma/client";

import { db } from "@/lib/db";
import type { RepositoryClient } from "@/repositories/repositoryTypes";

const defaultClient = db;

export const syncRepository = {
  appendEvent(
    input: {
      workspaceId: string;
      type: SyncEventType;
      entityId: string;
      payload: Prisma.InputJsonValue;
    },
    client: RepositoryClient = defaultClient
  ) {
    return client.syncEvent.create({
      data: input
    });
  },

  listEventsAfter(
    input: { workspaceId: string; after: number; limit: number },
    client: RepositoryClient = defaultClient
  ) {
    return client.syncEvent.findMany({
      where: {
        workspaceId: input.workspaceId,
        id: {
          // ⚠️ SENIOR NOTE: Cursor replay must be strictly forward-only or reconnect logic can double-apply events.
          gt: input.after
        }
      },
      orderBy: {
        id: "asc"
      },
      take: input.limit
    });
  },

  getLatestCursor(workspaceId: string, client: RepositoryClient = defaultClient) {
    return client.syncEvent.findFirst({
      where: {
        workspaceId
      },
      orderBy: {
        id: "desc"
      }
    });
  }
};
