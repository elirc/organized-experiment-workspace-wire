"use client";

/**
 * What this file does: Creates the React Query provider shared by client-rendered workspace UI.
 * What calls it: `src/app/layout.tsx`.
 * What it calls: `@tanstack/react-query`.
 * One thing a junior engineer would likely get wrong when writing something similar: Recreating the query client on every render and invalidating cache behavior accidentally.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 10_000,
            refetchOnWindowFocus: false
          }
        }
      })
  );

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
