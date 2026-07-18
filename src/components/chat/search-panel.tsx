"use client";

import { useDeferredValue, useState } from "react";

import { useSearchMessages } from "@/hooks/useSearchMessages";

export function SearchPanel({ workspaceId }: { workspaceId: string }) {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const search = useSearchMessages(workspaceId, deferredQuery);

  return (
    <section className="rounded-3xl bg-white/80 p-5 shadow-panel">
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3"
        placeholder="Search visible messages"
      />

      <div className="mt-4 space-y-3">
        {search.data?.results?.map((result) => (
          <article key={String(result.id)} className="rounded-2xl border border-stone-200 p-3">
            <p className="text-sm text-ink">{String(result.content ?? "")}</p>
          </article>
        )) ?? null}
      </div>
    </section>
  );
}
