"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch } from "@/lib/fetcher";

export function useChannelMessages(workspaceId: string, channelId: string) {
  return useQuery({
    queryKey: ["channel-messages", workspaceId, channelId],
    queryFn: () =>
      apiFetch<{ messages: Array<Record<string, unknown>> }>(
        `/api/workspaces/${workspaceId}/channels/${channelId}/messages`
      ),
    enabled: Boolean(channelId)
  });
}

export function useSendChannelMessage(workspaceId: string, channelId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: { content: string; parentMessageId?: string; attachmentIds: string[] }) =>
      apiFetch<{ message: Record<string, unknown> }>(
        `/api/workspaces/${workspaceId}/channels/${channelId}/messages`,
        {
          method: "POST",
          body: JSON.stringify(input)
        }
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["channel-messages", workspaceId, channelId]
      });
    }
  });
}

export function useMarkChannelRead(workspaceId: string, channelId: string) {
  return useMutation({
    mutationFn: (lastReadEventId: number) =>
      apiFetch<{ readState: Record<string, unknown> }>(
        `/api/workspaces/${workspaceId}/channels/${channelId}/messages`,
        {
          method: "PATCH",
          body: JSON.stringify({ lastReadEventId })
        }
      )
  });
}
