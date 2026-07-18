# Build Journal

## Stage 1
Built the project skeleton, config, and Prisma model in `package.json`, `tsconfig.json`, and `prisma/schema.prisma`.
Decision made: use Next.js + TypeScript + Prisma + PostgreSQL + REST + Socket.IO-style websocket gateway.
Why: the app needs both structured CRUD-style APIs and long-lived realtime connections, and this stack keeps the boundaries explicit.

## Stage 2
Built auth, tenancy, permissions, and repositories in `src/lib/auth/session.ts`, `src/lib/tenancy/workspaceContext.ts`, `src/lib/permissions/policy.ts`, and `src/repositories/*`.
Decision made: model workspace membership as the primary tenant context instead of threading raw user IDs through services.
Why: nearly every permission decision depends on role plus workspace ownership, not just identity.

## Stage 3
Built message, channel, DM, sync, presence, and attachment services plus the REST handlers in `src/services/*` and `src/app/api/*`.
Decision made: use durable `SyncEvent` rows for reconnect instead of relying only on live sockets.
Why: websocket delivery is not enough after tab sleep, reconnects, or process restarts.

## Stage 4
Built the React shell, React Query hooks, and websocket client integration in `src/components/*` and `src/hooks/*`.
Decision made: keep React components thin and move product rules to services.
Why: the teaching goal is backend-oriented product engineering, and UI files should not become hidden business-logic containers.

## Stage 5
Added focused tests and seed data in `tests/*` and `prisma/seed.ts`, then wrote the architecture and learning docs in `docs/`.
Decision made: favor a small set of tests aimed at permission, validation, state transition, and isolation risks.
Why: those are the highest-signal failures for a messaging system with shared data.

## Major Decisions

### Decision: Realtime Transport And Reconnect Strategy
Why it matters: the wrong choice either hides business logic in websocket handlers or makes reconnect recovery unreliable.
Options:
1. Polling only. Simple, but weak for typing indicators and message latency.
2. Route-handler-only sockets. Tempting in small demos, but deployment/runtime behavior gets muddy and reconnect replay is still unsolved.
3. Dedicated websocket gateway plus REST sync. Slightly more moving parts, but the transport boundary is explicit and replay is straightforward.
Chosen: option 3.
Why this won over the others: `src/lib/realtime/socketServer.ts`, `src/lib/realtime/realtimeBus.ts`, and `src/services/syncService.ts` cleanly separate live fanout from durable replay.
What junior/mid/senior engineers notice:
Junior: "Websockets give realtime updates."
Mid: "Websockets still need replay after reconnect."
Senior: "Transport delivery and durable state sync are different concerns and should fail independently."

### Decision: ORM Choice
Why it matters: the schema is dense, relational, and needs to be readable for learning.
Options:
1. Raw SQL. Maximum control, but a poor default for a codebase meant to teach layered application structure.
2. Drizzle. Excellent SQL transparency, but more manual work for a greenfield project this broad.
3. Prisma. Strong schema readability, ergonomic relations, and fast iteration for a multi-entity app.
Chosen: option 3.
Why this won over the others: `prisma/schema.prisma` is easier to read as the domain source of truth, and repositories still keep query shapes reviewable.
What junior/mid/senior engineers notice:
Junior: "Prisma is easier to write."
Mid: "Prisma helps keep the schema and code aligned."
Senior: "The ORM choice is acceptable because repositories still own query boundaries and we can swap specific hot paths later."

### Decision: Multi-Tenancy Shape
Why it matters: Slack-like products are naturally workspace-based, and tenant mistakes leak private data.
Options:
1. No tenancy, just users and channels. Faster, but unrealistic for the product domain.
2. Implicit workspace scoping only in UI routes. Fragile and unsafe.
3. First-class `Workspace` tenancy with `workspaceId` on tenant-owned rows and membership-derived request context.
Chosen: option 3.
Why this won over the others: `src/lib/tenancy/workspaceContext.ts` and the repository filters make the tenant boundary visible in code review.
What junior/mid/senior engineers notice:
Junior: "Workspace IDs organize the data."
Mid: "Membership lookup is part of auth."
Senior: "Every tenant-owned query must still carry the tenant predicate, even with globally unique IDs."

## PR Slices

### Slice 1
Purpose in one sentence: Establish the domain model, tenancy, auth, and repository boundaries.
Files with novel logic: `prisma/schema.prisma`, `src/lib/auth/session.ts`, `src/lib/tenancy/workspaceContext.ts`, `src/repositories/workspaceRepository.ts`, `src/repositories/messageRepository.ts`
Reviewer focus:
`prisma/schema.prisma` — verify `workspaceId` exists on tenant-owned models and thread/read-state relations are coherent.
`src/lib/tenancy/workspaceContext.ts` — verify the membership lookup is mandatory before workspace access.
`src/repositories/messageRepository.ts` — verify every message query includes `workspaceId`.
What a junior reviewer might approve without questioning: A globally unique `message.id` lookup that silently drops the workspace predicate.

### Slice 2
Purpose in one sentence: Implement service-layer business rules for channels, messages, DMs, notifications, sync, and attachments.
Files with novel logic: `src/services/channelService.ts`, `src/services/messageService.ts`, `src/services/directMessageService.ts`, `src/services/presenceService.ts`, `src/services/attachmentService.ts`
Reviewer focus:
`src/services/messageService.ts` — verify the transaction boundary wraps message write, notifications, attachments, audit, and sync.
`src/services/channelService.ts` — verify private-channel access is checked after the channel load.
`src/services/directMessageService.ts` — verify DM authorization uses conversation participation, not just workspace membership.
What a junior reviewer might approve without questioning: Publishing realtime events before the transaction commits.

### Slice 3
Purpose in one sentence: Expose the backend through thin REST handlers and a websocket gateway.
Files with novel logic: `src/app/api/workspaces/[workspaceId]/channels/[channelId]/messages/route.ts`, `src/app/api/workspaces/[workspaceId]/search/route.ts`, `src/lib/realtime/socketServer.ts`, `src/lib/realtime/socketAuth.ts`, `src/lib/routeHandler.ts`
Reviewer focus:
`src/lib/realtime/socketServer.ts` — verify room subscription checks membership against the requested workspace.
`src/app/api/workspaces/[workspaceId]/channels/[channelId]/messages/route.ts` — verify the route validates input before calling the service.
`src/lib/routeHandler.ts` — verify domain errors retain their intended status codes.
What a junior reviewer might approve without questioning: Letting websocket handlers trust a client-supplied workspace ID or user ID.

### Slice 4
Purpose in one sentence: Build the client shell, React Query hooks, and reconnect-aware realtime client.
Files with novel logic: `src/components/layout/workspace-shell.tsx`, `src/hooks/useWorkspaceRealtime.ts`, `src/hooks/useChannelMessages.ts`, `src/components/chat/message-composer.tsx`
Reviewer focus:
`src/hooks/useWorkspaceRealtime.ts` — verify reconnect uses the sync endpoint instead of assuming websocket continuity.
`src/components/layout/workspace-shell.tsx` — verify the UI stays a rendering layer rather than taking over permission logic.
`src/components/chat/message-composer.tsx` — verify uploads are decoupled from message persistence through attachment IDs.
What a junior reviewer might approve without questioning: A UI-only optimistic update that never reconciles against durable sync state.

### Slice 5
Purpose in one sentence: Add guardrail tests, seed data, and code-anchored docs.
Files with novel logic: `tests/services/channelService.permissions.test.ts`, `tests/services/messageService.transition.test.ts`, `tests/repositories/messageRepository.isolation.test.ts`, `prisma/seed.ts`, `docs/architecture/request-lifecycle.md`
Reviewer focus:
`tests/repositories/messageRepository.isolation.test.ts` — verify the test actually inspects workspace scoping, not just a happy path.
`prisma/seed.ts` — verify sample data respects the same permission model as production code.
`docs/architecture/request-lifecycle.md` — verify the documented paths match real files and functions.
What a junior reviewer might approve without questioning: Docs that describe generic patterns but do not name the actual files that enforce them.
