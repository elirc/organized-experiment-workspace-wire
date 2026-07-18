/**
 * What this file does: Starts a custom Next.js HTTP server and attaches the websocket gateway.
 * What calls it: This file is intended to be the production entrypoint instead of the stock `next start` when realtime sockets are required.
 * What it calls: `next`, Node HTTP, and `src/lib/realtime/socketServer.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Assuming Next route handlers can always act as a durable websocket host across deployment targets.
 */
import http from "node:http";

import next from "next";

import { attachSocketServer } from "./src/lib/realtime/socketServer";

const dev = process.env.NODE_ENV !== "production";
const hostname = "localhost";
const port = Number(process.env.PORT ?? 3000);
const app = next({ dev, hostname, port });
const handler = app.getRequestHandler();

app.prepare().then(() => {
  const server = http.createServer((request, response) => {
    handler(request, response);
  });

  attachSocketServer(server);
  server.listen(port, () => {
    console.log(`Workspace Wire listening on http://${hostname}:${port}`);
  });
});
