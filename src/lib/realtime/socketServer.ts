/**
 * What this file does: Boots the websocket server and mirrors presence/typing updates into workspace rooms.
 * What calls it: `server.ts`.
 * What it calls: Socket auth, workspace membership checks, `src/services/presenceService.ts`, and `src/services/syncService.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Letting any authenticated socket subscribe to any workspace room without verifying membership against the requested workspace.
 */
import type { Server as HttpServer } from "node:http";

import type { Server as IOServer, Socket } from "socket.io";
import { Server } from "socket.io";

import { realtimeEvents } from "@/lib/realtime/events";
import { subscribeToWorkspaceRealtimeEvents } from "@/lib/realtime/realtimeBus";
import { authenticateSocket } from "@/lib/realtime/socketAuth";
import { workspaceRepository } from "@/repositories/workspaceRepository";
import { presenceService } from "@/services/presenceService";

type WorkspaceSocket = Socket & {
  data: {
    userId?: string;
    membershipByWorkspace?: Record<string, { membershipId: string; role: "OWNER" | "ADMIN" | "MEMBER" | "GUEST" }>;
  };
};

function workspaceRoom(workspaceId: string) {
  return `workspace:${workspaceId}`;
}

async function subscribeToWorkspace(socket: WorkspaceSocket, workspaceId: string) {
  if (!socket.data.userId) {
    throw new Error("Socket is not authenticated");
  }

  const membership = await workspaceRepository.findMembershipByWorkspaceAndUser({
    workspaceId,
    userId: socket.data.userId
  });

  // ⚠️ SENIOR NOTE: Room joins are authorization decisions. Missing this membership check turns websocket rooms into a cross-tenant data leak.
  if (!membership) {
    throw new Error("Workspace access denied");
  }

  socket.data.membershipByWorkspace = {
    ...(socket.data.membershipByWorkspace ?? {}),
    [workspaceId]: {
      membershipId: membership.id,
      role: membership.role
    }
  };

  await socket.join(workspaceRoom(workspaceId));
  await presenceService.setPresence(
    {
      workspaceId,
      membershipId: membership.id,
      userId: membership.userId,
      role: membership.role
    },
    { status: "online" }
  );
}

export function attachSocketServer(server: HttpServer) {
  const io: IOServer = new Server(server, {
    path: "/api/socket",
    cors: {
      origin: true,
      credentials: true
    }
  });

  io.on("connection", async (socket: WorkspaceSocket) => {
    const session = await authenticateSocket(socket);

    if (!session) {
      socket.disconnect(true);
      return;
    }

    socket.data.userId = session.user.id;

    socket.on(realtimeEvents.subscribeWorkspace, async (workspaceId: string) => {
      try {
        await subscribeToWorkspace(socket, workspaceId);
      } catch {
        socket.emit(realtimeEvents.disconnected, {
          workspaceId
        });
      }
    });

    socket.on(
      "typing:update",
      async (payload: { workspaceId: string; channelId?: string; conversationId?: string; isTyping: boolean }) => {
        const membership = socket.data.membershipByWorkspace?.[payload.workspaceId];

        if (!membership || !socket.data.userId) {
          return;
        }

        const presence = await presenceService.setTyping(
          {
            workspaceId: payload.workspaceId,
            membershipId: membership.membershipId,
            userId: socket.data.userId,
            role: membership.role
          },
          payload
        );

        io.to(workspaceRoom(payload.workspaceId)).emit(realtimeEvents.typingUpdated, {
          membershipId: membership.membershipId,
          presence
        });
      }
    );

    socket.on("disconnect", async () => {
      const workspaceEntries = Object.entries(socket.data.membershipByWorkspace ?? {});

      await Promise.all(
        workspaceEntries.map(async ([workspaceId, membership]) => {
          const presence = await presenceService.setPresence(
            {
              workspaceId,
              membershipId: membership.membershipId,
              userId: socket.data.userId ?? "",
              role: membership.role
            },
            { status: "away" }
          );

          io.to(workspaceRoom(workspaceId)).emit(realtimeEvents.presenceUpdated, {
            membershipId: membership.membershipId,
            presence
          });
        })
      );
    });
  });

  subscribeToWorkspaceRealtimeEvents((event) => {
    io.to(workspaceRoom(event.workspaceId)).emit(realtimeEvents.syncEvent, {
      cursor: event.cursor,
      type: event.type,
      entityId: event.entityId,
      payload: event.payload
    });
  });

  return io;
}
