/**
 * What this file does: Writes lightweight audit events for privileged or moderation-sensitive actions.
 * What calls it: `src/services/channelService.ts` and `src/services/messageService.ts`.
 * What it calls: `src/lib/db.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Logging only to stdout, which disappears when you need a historical answer about who changed what.
 */
import type { Prisma } from "@prisma/client";

import { db } from "@/lib/db";
import type { RepositoryClient } from "@/repositories/repositoryTypes";

const defaultClient = db;

export const auditRepository = {
  write(
    input: {
      workspaceId: string;
      actorMembershipId: string;
      action: string;
      targetType: string;
      targetId: string;
      metadata: Prisma.InputJsonValue;
    },
    client: RepositoryClient = defaultClient
  ) {
    return client.auditLog.create({
      data: input
    });
  }
};
