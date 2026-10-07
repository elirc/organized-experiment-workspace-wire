# Load-Bearing Files

`prisma/schema.prisma`
What it does: Defines the tenant-aware relational model and sync/audit primitives.
What calls it: Prisma Client generation and every repository query.
What it calls: No runtime calls; it is the source model for the generated client.
What would break or become insecure if this file were wrong: Missing `workspaceId` fields or bad relations would undermine tenant isolation and message integrity.
What a junior engineer would likely miswrite here: Omitting read-state or sync-event tables and trying to bolt them on later from UI behavior.

`src/lib/auth/session.ts`
What it does: Creates and verifies cookie-backed hashed sessions.
What calls it: `src/services/authService.ts`, `src/lib/tenancy/workspaceContext.ts`, `src/lib/realtime/socketAuth.ts`, `src/app/page.tsx`, and `src/app/api/auth/logout/route.ts`.
What it calls: `src/repositories/sessionRepository.ts` and Next's `cookies()`.
What would break or become insecure if this file were wrong: Session hijacking, stale-session acceptance, or broken websocket auth.
What a junior engineer would likely miswrite here: Storing raw tokens in the database or skipping expiry checks.

`src/lib/tenancy/workspaceContext.ts`
What it does: Turns an authenticated user into a workspace-scoped membership.
What calls it: Every workspace API route and workspace page.
What it calls: `src/lib/auth/session.ts` and `src/repositories/workspaceRepository.ts`.
What would break or become insecure if this file were wrong: Cross-workspace reads and writes would become possible.
What a junior engineer would likely miswrite here: Verifying login but not the workspace membership tied to the route param.

`src/services/channelService.ts`
What it does: Owns channel creation, private-channel access, audit logging, and sync-event fanout.
What calls it: `src/app/api/workspaces/[workspaceId]/channels/route.ts` and `src/app/workspace/[workspaceId]/channel/[channelId]/page.tsx`.
What it calls: `src/lib/permissions/policy.ts`, `src/repositories/channelRepository.ts`, `src/repositories/workspaceRepository.ts`, `src/repositories/auditRepository.ts`, `src/repositories/syncRepository.ts`, and `src/lib/realtime/realtimeBus.ts`.
What would break or become insecure if this file were wrong: Private channels could leak or unauthorized members could create channels.
What a junior engineer would likely miswrite here: Checking only workspace role and forgetting the private-channel membership rule.

`src/services/messageService.ts`
What it does: Coordinates channel-message writes, threading rules, notifications, attachments, read state, audit, and sync.
What calls it: `src/app/api/workspaces/[workspaceId]/channels/[channelId]/messages/route.ts` and `src/app/api/workspaces/[workspaceId]/channels/[channelId]/threads/[threadMessageId]/route.ts`.
What it calls: `src/services/channelService.ts` plus channel, message, attachment, notification, audit, sync, and workspace repositories, and `src/lib/realtime/realtimeBus.ts`.
What would break or become insecure if this file were wrong: Thread rules, mentions, read-state consistency, and reconnect behavior would all drift.
What a junior engineer would likely miswrite here: Splitting side effects across multiple non-transactional calls.

`src/repositories/messageRepository.ts`
What it does: Issues the most sensitive workspace-scoped queries in the app.
What calls it: `src/services/messageService.ts`, `src/services/directMessageService.ts`, and `src/services/searchService.ts`.
What it calls: Prisma via `src/lib/db.ts`.
What would break or become insecure if this file were wrong: Search and history reads could return private or cross-tenant content.
What a junior engineer would likely miswrite here: Reusing the same query shape for channels and DMs without honoring their different visibility boundaries.
Current defect: `messageInclude` (lines 14-21) and the search include (lines 140-145) use `user: true`, so every message payload carries the author's `passwordHash`. This file is load-bearing for *column* exposure as well as row scoping.

`src/lib/realtime/socketServer.ts`
What it does: Authenticates sockets, authorizes workspace subscriptions, and fans out live events.
What calls it: `server.ts`.
What it calls: `src/lib/realtime/socketAuth.ts`, `src/repositories/workspaceRepository.ts`, and `src/services/presenceService.ts`.
What would break or become insecure if this file were wrong: Any authenticated user could subscribe to arbitrary workspace rooms.
What a junior engineer would likely miswrite here: Joining rooms on client-supplied workspace IDs without server verification.
Current limits: rooms are per workspace only, so private-channel and DM events reach every member (lines 143-150); sessions and memberships are never re-checked after the join; CORS reflects any origin with credentials (lines 65-71).

`src/hooks/useWorkspaceRealtime.ts`
What it does: Reconciles websocket delivery with REST-based replay after reconnect.
What calls it: `src/components/layout/workspace-shell.tsx`.
What it calls: `src/lib/realtime/events.ts`, `/api/workspaces/[workspaceId]/sync`, and `/api/workspaces/[workspaceId]/presence`.
What would break or become insecure if this file were wrong: Users would miss messages after reconnect or see stale unread state.
What a junior engineer would likely miswrite here: Trusting a dropped websocket connection to recover itself without replay.

`src/lib/routeHandler.ts`
What it does: Maps thrown errors to the JSON error envelope (lines 12-22).
What calls it: Every route handler under `src/app/api` (in each `catch`).
What it calls: `src/lib/errors.ts` (`AppError`), `src/lib/http.ts` (`fail()`), and `zod` (`ZodError`).
What would break or become insecure if this file were wrong: Clients would see wrong status codes, or internal error messages could leak. Today the fallback hides internals correctly, but it also hides every unmapped error: malformed JSON and Prisma constraint violations return 500, and nothing is logged.
What a junior engineer would likely miswrite here: Returning `error.message` for unknown errors, which leaks stack-adjacent details such as SQL fragments from Prisma.

`src/lib/realtime/realtimeBus.ts`
What it does: An in-process `EventEmitter` (line 17) that decouples services from Socket.IO.
What calls it: `channelService`, `messageService`, `directMessageService`, `presenceService` (publish) and `socketServer.ts` (subscribe, line 143).
What it calls: Node `events`.
What would break or become insecure if this file were wrong: If services published before commit, clients would refetch and not find the row. If the app ran as more than one process, events published in one would never reach sockets in another.
What a junior engineer would likely miswrite here: Importing the Socket.IO server directly into services.

`src/services/presenceService.ts`
What it does: Holds presence and typing in an in-memory map (line 18) and also appends every change as a durable `SyncEvent`.
What calls it: `src/lib/realtime/socketServer.ts` and `src/app/api/workspaces/[workspaceId]/presence/route.ts`.
What it calls: `src/repositories/syncRepository.ts` and `src/lib/realtime/realtimeBus.ts`.
What would break or become insecure if this file were wrong: Presence would drift after restarts (the map is per process), and because each typing change writes a row, a chatty client inflates the `SyncEvent` table and triggers refetches in every tab.
What a junior engineer would likely miswrite here: Exactly what happened here: describing presence as ephemeral while persisting each change in the durable event log.

`src/lib/env.ts`
What it does: Validates configuration once at import time (lines 9-21).
What calls it: `src/lib/db.ts` and `src/services/attachmentService.ts`.
What it calls: `zod`.
What would break or become insecure if this file were wrong: Missing configuration would surface as runtime errors deep inside requests. Because it parses at import time, it also makes every module that imports `db` fail to load in tests without env vars.
What a junior engineer would likely miswrite here: Requiring a secret (here `SESSION_SECRET`) that no code reads, which gives readers the false impression that sessions are signed.

## Exercises

Goal: rank the files by blast radius. **Check:** for each file above, write one sentence describing the worst bug a one-line change could introduce, and order them. Compare your top three with the "Verified findings" list in `docs/architecture/README.md`.

Goal: verify caller lists. **Check:** for `src/lib/auth/session.ts` and `src/repositories/workspaceRepository.ts`, grep for imports and confirm that the "What calls it" lines above are complete.
