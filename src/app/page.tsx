import { redirect } from "next/navigation";

import { readAppSession } from "@/lib/auth/session";
import { workspaceRepository } from "@/repositories/workspaceRepository";

export default async function HomePage() {
  const session = await readAppSession();

  if (!session) {
    redirect("/login");
  }

  const workspaces = await workspaceRepository.listForUser(session.user.id);

  if (workspaces.length === 0) {
    return (
      <main className="mx-auto max-w-3xl p-10">
        <h1 className="text-3xl font-semibold">No workspaces found</h1>
        <p className="mt-3 text-stone-600">
          Seed the database with a sample workspace to explore the flows in this project.
        </p>
      </main>
    );
  }

  redirect(`/workspace/${workspaces[0].workspaceId}`);
}
