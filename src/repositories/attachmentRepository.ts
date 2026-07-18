/**
 * What this file does: Persists attachment metadata separately from message bodies.
 * What calls it: `src/services/attachmentService.ts` and `src/services/messageService.ts`.
 * What it calls: `src/lib/db.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Treating file storage and metadata storage as the same concern, which makes cleanup and permissions much harder later.
 */
import { db } from "@/lib/db";
import type { RepositoryClient } from "@/repositories/repositoryTypes";

const defaultClient = db;

export const attachmentRepository = {
  create(
    input: {
      workspaceId: string;
      messageId?: string | null;
      uploadedByMembershipId: string;
      fileName: string;
      contentType: string;
      sizeBytes: number;
      storagePath: string;
    },
    client: RepositoryClient = defaultClient
  ) {
    return client.attachment.create({
      data: input
    });
  },

  findPendingByIds(
    input: { workspaceId: string; attachmentIds: string[]; uploadedByMembershipId: string },
    client: RepositoryClient = defaultClient
  ) {
    return client.attachment.findMany({
      where: {
        workspaceId: input.workspaceId,
        id: {
          in: input.attachmentIds
        },
        uploadedByMembershipId: input.uploadedByMembershipId,
        // ⚠️ SENIOR NOTE: Only unattached uploads can be bound to a new message, which prevents one upload from being "reused" across contexts unexpectedly.
        messageId: null
      }
    });
  },

  attachToMessage(
    input: { workspaceId: string; messageId: string; attachmentIds: string[] },
    client: RepositoryClient = defaultClient
  ) {
    if (input.attachmentIds.length === 0) {
      return Promise.resolve({ count: 0 });
    }

    return client.attachment.updateMany({
      where: {
        workspaceId: input.workspaceId,
        id: {
          in: input.attachmentIds
        },
        // ⚠️ SENIOR NOTE: Requiring `messageId: null` prevents an already-sent attachment from being rebound to another message.
        messageId: null
      },
      data: {
        messageId: input.messageId
      }
    });
  }
};
