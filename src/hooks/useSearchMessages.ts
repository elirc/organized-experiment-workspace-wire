"use client";

import { useQuery } from "@tanstack/react-query";

import { apiFetch } from "@/lib/fetcher";

export function useSearchMessages(workspaceId: string, query: string) {
  return useQuery({
    queryKey: ["message-search", workspaceId, query],
    queryFn: () =>
      apiFetch<{ results: Array<Record<string, unknown>> }>(
        `/api/workspaces/${workspaceId}/search?query=${encodeURIComponent(query)}`
      ),
    enabled: query.trim().length >= 2
  });
}
