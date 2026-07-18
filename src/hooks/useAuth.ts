"use client";

/**
 * What this file does: Encapsulates login and logout mutations for auth UI.
 * What calls it: `src/components/auth/login-form.tsx`.
 * What it calls: `src/lib/fetcher.ts` and React Query mutations.
 * One thing a junior engineer would likely get wrong when writing something similar: Putting auth form submission logic directly in the page component and making it hard to reuse or test.
 */
import { useMutation } from "@tanstack/react-query";

import { apiFetch } from "@/lib/fetcher";

export function useLogin() {
  return useMutation({
    mutationFn: (input: { email: string; password: string }) =>
      apiFetch<{ user: { id: string; email: string; displayName: string } }>(
        "/api/auth/login",
        {
          method: "POST",
          body: JSON.stringify(input)
        }
      )
  });
}

export function useLogout() {
  return useMutation({
    mutationFn: () =>
      apiFetch<{ success: boolean }>("/api/auth/logout", {
        method: "POST",
        body: JSON.stringify({})
      })
  });
}
