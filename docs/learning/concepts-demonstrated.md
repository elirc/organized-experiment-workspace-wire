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
Also see: `src/app/api/workspaces/[workspaceId]/channels/[channelId]/messages/route.ts` for where `.parse()` is invoked.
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
