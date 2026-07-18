"use client";

import { useQuery } from "@tanstack/react-query";

import { apiFetch } from "@/lib/fetcher";

export function useNotifications(workspaceId: string) {
  return useQuery({
    queryKey: ["notifications", workspaceId],
    queryFn: () =>
      apiFetch<{ notifications: Array<Record<string, unknown>> }>(
        `/api/workspaces/${workspaceId}/notifications`
      )
  });
}
