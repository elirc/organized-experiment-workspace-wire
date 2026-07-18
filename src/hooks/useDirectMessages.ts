"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch } from "@/lib/fetcher";

export function useDirectMessages(workspaceId: string, conversationId: string) {
  return useQuery({
    queryKey: ["direct-messages", workspaceId, conversationId],
    queryFn: () =>
      apiFetch<{ messages: Array<Record<string, unknown>> }>(
        `/api/workspaces/${workspaceId}/dms/${conversationId}/messages`
      ),
    enabled: Boolean(conversationId)
  });
}

export function useSendDirectMessage(workspaceId: string, conversationId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: { content: string; attachmentIds: string[] }) =>
      apiFetch<{ message: Record<string, unknown> }>(
        `/api/workspaces/${workspaceId}/dms/${conversationId}/messages`,
        {
          method: "POST",
          body: JSON.stringify(input)
        }
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["direct-messages", workspaceId, conversationId]
      });
    }
  });
}
