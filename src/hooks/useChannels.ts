"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch } from "@/lib/fetcher";

export function useChannels(workspaceId: string) {
  return useQuery({
    queryKey: ["channels", workspaceId],
    queryFn: () =>
      apiFetch<{ channels: Array<{ id: string; name: string; visibility: string }> }>(
        `/api/workspaces/${workspaceId}/channels`
      )
  });
}

export function useCreateChannel(workspaceId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: {
      name: string;
      description?: string;
      visibility: "PUBLIC" | "PRIVATE";
      initialMemberIds: string[];
    }) =>
      apiFetch<{ channel: { id: string; name: string } }>(
        `/api/workspaces/${workspaceId}/channels`,
        {
          method: "POST",
          body: JSON.stringify(input)
        }
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["channels", workspaceId] });
    }
  });
}
