/**
 * Why this test exists: Threading rules are subtle, and allowing replies to replies would create a harder-to-maintain message tree than the rest of the codebase expects.
 * What production bug this catches: A regression where nested thread replies slip through and break unread counts, search assumptions, or thread rendering.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { db } from "@/lib/db";
import { messageRepository } from "@/repositories/messageRepository";
import { channelService } from "@/services/channelService";
import { messageService } from "@/services/messageService";

describe("messageService.postChannelMessage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects replies to replies with a 409 conflict", async () => {
    vi.spyOn(channelService, "requireChannelAccess").mockResolvedValue({
      id: "channel_1"
    } as never);
    vi.spyOn(db, "$transaction").mockImplementation(async (callback: any) => callback({}));
    vi.spyOn(messageRepository, "findById").mockResolvedValue({
      id: "message_root",
      channelId: "channel_1",
      authorMembershipId: "membership_other",
      parentMessageId: "already-threaded"
    } as never);

    await expect(
      messageService.postChannelMessage(
        {
          workspaceId: "workspace_1",
          membershipId: "membership_1",
          userId: "user_1",
          role: "MEMBER"
        },
        {
          channelId: "channel_1",
          content: "Nested reply attempt",
          parentMessageId: "message_root",
          attachmentIds: []
        }
      )
    ).rejects.toMatchObject({
      status: 409,
      message: "Replies must target the top-level thread message"
    });
  });
});
