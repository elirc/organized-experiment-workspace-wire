# Build Journal

## Stage 1
Built the project skeleton, config, and Prisma model in `package.json`, `tsconfig.json`, and `prisma/schema.prisma`.
Decision made: use Next.js + TypeScript + Prisma + PostgreSQL + REST + a Socket.IO websocket gateway (`socket.io` / `socket.io-client` 4.8 in `package.json`, attached by a custom `server.ts`).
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
`src/services/messageService.ts` — verify the transaction boundary wraps message write, notifications, attachments, audit, and sync. (It does, lines 83-240; the channel access check at line 81 sits just outside it. `directMessageService.postMessage()` has the same shape but writes no audit row and no notifications.)
`src/services/channelService.ts` — verify private-channel access is checked after the channel load.
`src/services/directMessageService.ts` — verify DM authorization uses conversation participation, not just workspace membership.
What a junior reviewer might approve without questioning: Publishing realtime events before the transaction commits.

### Slice 3
Purpose in one sentence: Expose the backend through thin REST handlers and a websocket gateway.
Files with novel logic: `src/app/api/workspaces/[workspaceId]/channels/[channelId]/messages/route.ts`, `src/app/api/workspaces/[workspaceId]/search/route.ts`, `src/lib/realtime/socketServer.ts`, `src/lib/realtime/socketAuth.ts`, `src/lib/routeHandler.ts`
Reviewer focus:
`src/lib/realtime/socketServer.ts` — verify room subscription checks membership against the requested workspace.
`src/app/api/workspaces/[workspaceId]/channels/[channelId]/messages/route.ts` — verify the route validates input before calling the service.
`src/lib/routeHandler.ts` — verify domain errors retain their intended status codes. (They do; non-domain errors such as `SyntaxError` from `request.json()` and Prisma constraint errors all collapse to 500.)
What a junior reviewer might approve without questioning: Letting websocket handlers trust a client-supplied workspace ID or user ID. The handlers here do not; `typing:update` looks up the cached membership for the supplied `workspaceId` (`socketServer.ts` line 96). What a reviewer at this slice should have questioned instead is the bus fan-out at lines 143-150, which sends every workspace event to every member regardless of channel access.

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

## Post-build review: what the slices left unfinished

A later documentation pass re-read the code against these docs. The paths and function names were accurate; the problems were in ordering claims and in what the slices never finished. Listed with the slice that should have caught each.

| Slice | Gap | Evidence |
| --- | --- | --- |
| 1 | Repositories include full `User` rows, so `passwordHash` reaches API responses and the client shell | `messageRepository.ts` lines 14-21, `directConversationRepository.ts` lines 29-38 and 58-68 |
| 1 | `SyncEvent` rows are scoped by workspace only; private channel names travel in `CHANNEL_CREATED` | `syncRepository.ts` lines 29-46, `channelService.ts` lines 77-81 |
| 2 | Presence and typing are persisted as sync events on every change, despite being described as ephemeral | `presenceService.ts` lines 53-58 and 92-97 |
| 2 | No code marks notifications read; `canModerateChannel()` is never called; `Message.deletedAt`, `MessageKind` and `MESSAGE_DELETED` have no writer | grep across `src/` |
| 3 | Validation runs after context resolution in every route (earlier docs said the reverse); malformed JSON and unique violations become 500 | e.g. `messages/route.ts` lines 34-36, `routeHandler.ts` lines 12-22 |
| 3 | Sockets are never re-authorized after logout or membership removal; CORS reflects any origin | `socketServer.ts` lines 65-81 |
| 4 | The client discards `events` from `/sync` and refetches everything on every event, including each typing keystroke | `useWorkspaceRealtime.ts` lines 37-49 and 76-83 |
| 4 | Read-state hooks exist but are not wired into the UI; there is no thread UI, so `parentMessageId` is reachable only through the API | `useChannelMessages.ts` lines 38-49, `message-composer.tsx` lines 53-57 |
| 5 | Three of four tests need env vars and a generated Prisma client to import, and there is no `.env.example` | `src/lib/env.ts` line 16, `src/lib/db.ts` lines 16-24 |
| 5 | The seed is not idempotent for messages: each run inserts the three sample messages and the sync event again | `prisma/seed.ts` lines 174-213 use `create`, not `upsert` |

Senior takeaway: the build got the *row* boundary (tenant and participant filters) right almost everywhere, and got the *column* boundary (what fields leave the server) and the *delivery* boundary (who receives realtime events) wrong. Those are the two review questions to add to every slice: "which columns does this return?" and "who receives this event?"

## Exercises

Goal: practice slice review. **Check:** pick Slice 2 and write three review comments that a senior would leave, each with a file and line number from this repository.

Goal: re-order the slices. **Check:** argue whether the sync-event scoping problem is cheaper to fix in Slice 1 (repository filter) or Slice 3 (socket rooms), and list the files each option touches.
