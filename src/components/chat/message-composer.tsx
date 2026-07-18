"use client";

import { useState } from "react";

import { useUploadAttachment } from "@/hooks/useUploadAttachment";

export function MessageComposer({
  workspaceId,
  onSend,
  onTyping
}: {
  workspaceId: string;
  onSend: (input: { content: string; attachmentIds: string[] }) => Promise<void>;
  onTyping: (isTyping: boolean) => void;
}) {
  const [content, setContent] = useState("");
  const [attachmentIds, setAttachmentIds] = useState<string[]>([]);
  const uploadAttachment = useUploadAttachment(workspaceId);

  return (
    <section className="rounded-3xl bg-panel p-5 shadow-panel">
      <textarea
        value={content}
        onChange={(event) => {
          setContent(event.target.value);
          onTyping(event.target.value.trim().length > 0);
        }}
        className="min-h-32 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3"
        placeholder="Write a message. Mention a membership with @[membershipId] to trigger a notification."
      />

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <label className="rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm text-ink">
          Attach file
          <input
            type="file"
            className="hidden"
            onChange={async (event) => {
              const file = event.target.files?.[0];

              if (!file) {
                return;
              }

              const result = await uploadAttachment.mutateAsync(file);
              setAttachmentIds((current) => [...current, result.attachment.id]);
            }}
          />
        </label>

        <button
          className="rounded-2xl bg-accent px-4 py-2 font-medium text-white"
          onClick={async () => {
            await onSend({
              content,
              attachmentIds
            });
            setContent("");
            setAttachmentIds([]);
            onTyping(false);
          }}
          type="button"
        >
          Send
        </button>
      </div>
    </section>
  );
}
