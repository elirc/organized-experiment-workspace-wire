/**
 * Why this test exists: Message creation is the hottest write path in the app, so invalid input must fail at the schema boundary before business logic runs.
 * What production bug this catches: Empty or whitespace-only messages slipping through when a client-side validation path is bypassed.
 */
import { describe, expect, it } from "vitest";

import { createChannelMessageSchema } from "@/lib/validation/messageSchemas";

describe("createChannelMessageSchema", () => {
  it("rejects whitespace-only content", () => {
    expect(() =>
      createChannelMessageSchema.parse({
        content: "   ",
        attachmentIds: []
      })
    ).toThrowError(/required/i);
  });
});
