"use client";

import { useMutation } from "@tanstack/react-query";

export function useUploadAttachment(workspaceId: string) {
  return useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch(`/api/workspaces/${workspaceId}/attachments`, {
        method: "POST",
        body: formData
      });

      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error?.message ?? "Upload failed");
      }

      return payload.data as { attachment: { id: string; fileName: string } };
    }
  });
}
