/**
 * What this file does: Returns durable sync events so clients can recover after reconnects or tab suspension.
 * What calls it: `src/app/api/workspaces/[workspaceId]/sync/route.ts` and the websocket reconnect flow.
 * What it calls: `src/repositories/syncRepository.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Assuming websocket delivery is sufficient and skipping any replay mechanism entirely.
 */
import { syncRepository } from "@/repositories/syncRepository";
import type { WorkspaceContext } from "@/types/auth";

export const syncService = {
  async syncWorkspace(context: WorkspaceContext, input: { after: number; limit: number }) {
    const [events, latest] = await Promise.all([
      syncRepository.listEventsAfter(
        {
          workspaceId: context.workspaceId,
          after: input.after,
          limit: input.limit
        }
      ),
      syncRepository.getLatestCursor(context.workspaceId)
    ]);

    return {
      // ⚠️ SENIOR NOTE: Returning the latest cursor even on empty pages lets the client close replay gaps without refetching indefinitely.
      events,
      latestCursor: latest?.id ?? input.after
    };
  }
};
