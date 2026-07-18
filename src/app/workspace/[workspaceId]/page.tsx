import { redirect } from "next/navigation";

import { requireWorkspaceContext } from "@/lib/tenancy/workspaceContext";
import { workspaceService } from "@/services/workspaceService";

export default async function WorkspaceHomePage({
  params
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  const context = await requireWorkspaceContext(workspaceId);
  const shell = await workspaceService.getWorkspaceShell(context);

  if (shell.channels[0]) {
    redirect(`/workspace/${workspaceId}/channel/${shell.channels[0].id}`);
  }

  if (shell.conversations[0]) {
    redirect(`/workspace/${workspaceId}/dm/${shell.conversations[0].id}`);
  }

  return (
    <main className="mx-auto max-w-2xl p-10">
      <h1 className="text-3xl font-semibold text-ink">Workspace is empty</h1>
      <p className="mt-3 text-stone-600">
        Add a channel or direct conversation through the seeded data or API routes to explore the rest of the flow.
      </p>
    </main>
  );
}
