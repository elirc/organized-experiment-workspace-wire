import { format } from "date-fns";

type MessageShape = {
  id: string;
  content: string;
  createdAt: string | Date;
  threadReplyCount?: number;
  authorMembership?: {
    user?: {
      displayName?: string;
    };
  };
};

export function MessageList({
  title,
  messages
}: {
  title: string;
  messages: MessageShape[];
}) {
  return (
    <section className="rounded-3xl bg-white/80 p-6 shadow-panel">
      <div className="mb-5 flex items-center justify-between">
        <h2 className="text-xl font-semibold text-ink">{title}</h2>
        <p className="text-sm text-stone-500">{messages.length} visible messages</p>
      </div>

      <div className="space-y-4">
        {messages.map((message) => (
          <article key={message.id} className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
            <div className="mb-2 flex items-center justify-between text-sm text-stone-500">
              <span>{message.authorMembership?.user?.displayName ?? "Unknown author"}</span>
              <span>{format(new Date(message.createdAt), "MMM d, h:mm a")}</span>
            </div>
            <p className="text-sm leading-6 text-ink">{message.content}</p>
            {message.threadReplyCount ? (
              <p className="mt-3 text-xs font-medium uppercase tracking-[0.18em] text-accent">
                {message.threadReplyCount} thread replies
              </p>
            ) : null}
          </article>
        ))}
      </div>
    </section>
  );
}
