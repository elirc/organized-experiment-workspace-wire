/**
 * What this file does: Stores uploaded files on disk and writes attachment metadata under workspace ownership.
 * What calls it: `src/app/api/workspaces/[workspaceId]/attachments/route.ts`.
 * What it calls: `src/repositories/attachmentRepository.ts`, `src/lib/env.ts`, and Node fs/path helpers.
 * One thing a junior engineer would likely get wrong when writing something similar: Trusting the incoming filename as a safe storage path and opening the door to path traversal bugs.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { attachmentRepository } from "@/repositories/attachmentRepository";
import type { WorkspaceContext } from "@/types/auth";

function sanitizeFileName(fileName: string) {
  return fileName.replace(/[^a-zA-Z0-9.-]/g, "_");
}

export const attachmentService = {
  async upload(
    context: WorkspaceContext,
    input: {
      fileName: string;
      contentType: string;
      bytes: Buffer;
    }
  ) {
    // ⚠️ SENIOR NOTE: File-size checks happen before disk writes so oversized uploads cannot consume local storage before validation.
    if (input.bytes.byteLength > 10 * 1024 * 1024) {
      throw new AppError("Files must be 10MB or smaller in this learning build", 400);
    }

    const safeName = sanitizeFileName(input.fileName);
    const relativePath = path.join(context.workspaceId, `${randomUUID()}-${safeName}`);
    const absolutePath = path.join(process.cwd(), env.UPLOAD_ROOT, relativePath);

    // ⚠️ SENIOR NOTE: The storage path includes the workspace ID so later cleanup and investigation stay tenant-aware.
    await mkdir(path.dirname(absolutePath), { recursive: true });
    await writeFile(absolutePath, input.bytes);

    return attachmentRepository.create({
      workspaceId: context.workspaceId,
      messageId: null,
      uploadedByMembershipId: context.membershipId,
      fileName: safeName,
      contentType: input.contentType,
      sizeBytes: input.bytes.byteLength,
      storagePath: relativePath
    });
  }
};
