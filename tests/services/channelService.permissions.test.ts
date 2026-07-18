/**
 * Why this test exists: Creating channels is a privileged action, and a guest bypass here would let low-trust users mutate shared workspace structure.
 * What production bug this catches: Accidentally widening channel-creation permissions during a future role-policy refactor.
 */
import { describe, expect, it } from "vitest";

import { channelService } from "@/services/channelService";

describe("channelService.createChannel", () => {
  it("rejects guests with a 403 authorization error", async () => {
    await expect(
      channelService.createChannel(
        {
          workspaceId: "workspace_1",
          membershipId: "membership_1",
          userId: "user_1",
          role: "GUEST"
        },
        {
          name: "private-design",
          description: "Should fail",
          visibility: "PRIVATE",
          initialMemberIds: []
        }
      )
    ).rejects.toMatchObject({
      status: 403,
      message: "Your role cannot create channels"
    });
  });
});
