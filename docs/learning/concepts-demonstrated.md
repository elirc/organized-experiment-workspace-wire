# Concepts Demonstrated

## Service Layer
Where to look: `src/services/messageService.ts` — `postChannelMessage()` owns business rules and orchestration instead of the route handler.
Also see: `src/services/channelService.ts` for a smaller service with auth, audit, and sync concerns.
Risk if wrong: Business rules leak into controllers and UI, making permission drift and inconsistent side effects more likely.

## Repository Pattern
Where to look: `src/repositories/messageRepository.ts` — `listChannelMessages()`, `searchMessages()`, and `upsertChannelReadState()` isolate Prisma query shapes.
Also see: `src/repositories/workspaceRepository.ts` for tenant-context reads.
Risk if wrong: Data access becomes scattered, hard to review, and easy to de-scope from the workspace boundary.

## Zod Validation Boundary
Where to look: `src/lib/validation/messageSchemas.ts` — `createChannelMessageSchema` and `syncQuerySchema` reject invalid payloads before business logic runs.
Also see: `src/app/api/workspaces/[workspaceId]/channels/[channelId]/messages/route.ts` for where `.parse()` is invoked (line 36 for POST, line 56 for PATCH, both after `requireWorkspaceContext()`), and `src/lib/routeHandler.ts` lines 13-15 for the 400 mapping.
Risk if wrong: Invalid shapes reach services and create brittle defensive code everywhere else.

## Auth Session Flow
Where to look: `src/lib/auth/session.ts` — `createAppSession()`, `readAppSession()`, and `readAppSessionFromToken()` manage hashed sessions.
Also see: `src/services/authService.ts` for credential verification before session creation.
Risk if wrong: Session hijacking, stale-session acceptance, or broken websocket auth.

## Role-Based Access Control
Where to look: `src/lib/permissions/policy.ts` — `canCreateChannel()`, `canAccessChannel()`, and `canPostMessage()`.
Also see: `src/services/channelService.ts` and `src/services/messageService.ts` for where those policy checks actually gate behavior.
Risk if wrong: Unauthorized workspace members could post, create channels, or read private spaces.

## Status Or State Transitions
Where to look: `src/services/messageService.ts` — the thread-root guard inside `postChannelMessage()` rejects replies to replies.
Also see: `tests/services/messageService.transition.test.ts` for the regression test protecting that transition.
Risk if wrong: Message trees stop matching the rendering, unread, and search assumptions elsewhere in the app.

## Audit Logging
Where to look: `src/repositories/auditRepository.ts` and the `auditRepository.write()` calls in `src/services/channelService.ts` and `src/services/messageService.ts`.
Also see: `prisma/schema.prisma` (`model AuditLog`).
Risk if wrong: Sensitive changes become difficult to reconstruct during incident review.

## Background-Style Async Workflow
Where to look: `src/lib/realtime/realtimeBus.ts` — `publishWorkspaceRealtimeEvent()` decouples committed business events from websocket transport.
Also see: `src/lib/realtime/socketServer.ts` for subscription to that bus and live fanout.
Risk if wrong: Service logic becomes transport-coupled or events are pushed before the transaction commits.

## Multi-Tenancy
Where to look: `src/lib/tenancy/workspaceContext.ts` — `requireWorkspaceContext()` creates the tenant-scoped request context.
Also see: `src/repositories/messageRepository.ts` and `src/repositories/channelRepository.ts` for repeated `workspaceId` filters, plus `prisma/schema.prisma` where tenant-owned tables carry `workspaceId`.
Risk if wrong: Cross-workspace data leaks become possible through read, search, or websocket flows.

## Reconnect And State Sync
Where to look: `src/services/syncService.ts` — `syncWorkspace()` returns cursor-based durable replay data.
Also see: `src/hooks/useWorkspaceRealtime.ts` for the client-side reconnect flow and `src/repositories/syncRepository.ts` for event persistence.
Risk if wrong: Users miss messages or unread state after reconnects and think the system is unreliable.

## Where each concept is weaker than it looks

These are verified gaps, useful as discussion material rather than as reasons to distrust the pattern.

- Service layer: audit logging exists for channel creation and channel messages (`channelService.ts` lines 86-98, `messageService.ts` lines 224-237) but not for DM messages or read-state updates, so "the service owns side effects" is applied unevenly.
- Repository pattern: repositories return full Prisma includes, and `user: true` (`messageRepository.ts` line 17, `directConversationRepository.ts` lines 34 and 63, `workspaceRepository.ts` lines 27 and 53) hands `passwordHash` to whoever receives the result. The message and DM includes reach the browser; the `workspaceRepository` results currently stay server-side (the pages pass `shell.channels` and `shell.conversations` to the client shell, not `shell.members`), but nothing in the repository prevents a future caller from returning them. A repository is also the right place to decide *which columns* leave the database.
- Zod boundary: schemas cover every JSON body and query string, and `ZodError` maps to 400 (`routeHandler.ts` lines 13-15). Malformed JSON and Prisma constraint errors are not covered and become 500.
- RBAC: four named predicates, but `canModerateChannel()` has no caller, and the OWNER/ADMIN private-channel rule is duplicated in three places (see `auth-and-permissions.md`).
- State transitions: the thread-depth rule is enforced, but `requireChannelAccess()` runs before the transaction (`messageService.ts` line 81 versus line 83). A member removed from a private channel between those two lines can still post once. This is a narrow time-of-check/time-of-use window, not an exploitable hole in practice.
- Background-style async: the bus is a Node `EventEmitter` (`realtimeBus.ts` line 17) and only works within one process; `socketServer.ts` and the route handlers share it only because `server.ts` runs Next and Socket.IO in the same process.
- Multi-tenancy: tenant isolation holds for every query read during this review. Within a tenant, the sync log and socket room are not filtered by channel or DM access.
- Reconnect and sync: durable rows are written, but the client discards `events` and refetches everything (`useWorkspaceRealtime.ts` lines 37-49). The cursor protocol is ready for incremental replay; the client does not use it yet.

## Exercise ladder

Each rung builds on the previous one. Do them in order.

1. Goal: name the layers. **Check:** for `POST .../messages`, list the route, context, service, and the five repositories touched, with one line number each, without opening `flow-traces.md`.
2. Goal: run the pure logic. **Check:** copy `canAccessChannel()` and `canManageWorkspace()` from `policy.ts` into a `.mjs` file and assert the PRIVATE-without-membership row of the role matrix (OWNER yes, ADMIN yes, MEMBER no, GUEST no) with `node --test`.
3. Goal: read a mention end to end. **Check:** explain why `@[<membership cuid>]` for a member who is not in a private channel creates no notification, citing `messageService.ts` lines 172-184.
4. Goal: find a leak by following data, not code paths. **Check:** starting from `prisma/schema.prisma` `User.passwordHash`, find every repository include that returns it and every route or page that serializes that result.
5. Goal: fix error mapping. **Check:** write the change to `handleRouteError()` that turns `SyntaxError` into 400 and a Prisma unique violation into 409, and name the request that previously returned 500 for each.
6. Goal: scope realtime delivery. **Check:** sketch per-channel rooms (`channel:<id>`) joined after `requireChannelAccess()`, and list which event types would move from the workspace room to channel or DM rooms.
7. Goal: make replay incremental. **Check:** change the client (on paper) to apply `events` from `/sync` and page while `events.length === limit`, and explain why the server's two non-transactional reads make `latestCursor` an upper bound, not the last event ID.
