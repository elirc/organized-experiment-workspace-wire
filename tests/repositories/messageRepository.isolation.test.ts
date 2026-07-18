/**
 * Why this test exists: Search is a classic data-leak surface because it cuts across many records quickly.
 * What production bug this catches: A refactor that drops the workspace filter or accessible-entity filters and starts returning private data across tenants.
 */
import { describe, expect, it, vi } from "vitest";

import { messageRepository } from "@/repositories/messageRepository";

describe("messageRepository.searchMessages", () => {
  it("scopes the query to one workspace and the caller's accessible entities", async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const fakeClient = {
      message: {
        findMany
      }
    };

    await messageRepository.searchMessages(
      {
        workspaceId: "workspace_1",
        accessibleChannelIds: ["channel_a"],
        userConversationIds: ["dm_a"],
        query: "deploy",
        limit: 20
      },
      fakeClient as never
    );

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          workspaceId: "workspace_1",
          OR: [
            { channelId: { in: ["channel_a"] } },
            { directConversationId: { in: ["dm_a"] } }
          ]
        })
      })
    );
  });
});
