/**
 * What this file does: Authenticates websocket handshakes using the same session cookies as REST.
 * What calls it: `src/lib/realtime/socketServer.ts`.
 * What it calls: `src/lib/auth/session.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Accepting a user ID passed from the browser instead of verifying a server-issued session.
 */
import { parse } from "cookie";
import type { Socket } from "socket.io";

import { readAppSessionFromToken } from "@/lib/auth/session";

export async function authenticateSocket(socket: Socket) {
  const cookieHeader = socket.handshake.headers.cookie;
  const cookies = parse(cookieHeader ?? "");
  const session = await readAppSessionFromToken(cookies.ww_session);

  return session;
}
