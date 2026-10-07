# Architecture Overview

Workspace Wire is a Slack-like messaging platform built around a strict server-side boundary: route handlers validate input, services apply business rules, repositories own database queries, and the websocket layer only fans out already-authorized workspace events. The top-level shape is meant to be easy to read as a backend-oriented product app rather than a tutorial scaffold.

`src/app/` contains the UI routes and REST handlers. Examples: `src/app/workspace/[workspaceId]/channel/[channelId]/page.tsx` server-renders an authorized channel view, while `src/app/api/workspaces/[workspaceId]/channels/[channelId]/messages/route.ts` is the HTTP boundary for channel history and message creation.

`src/services/` contains the business logic. `src/services/messageService.ts` owns thread rules, notifications, read-state updates, and sync-event creation; `src/services/channelService.ts` owns channel creation and private-channel access rules.

`src/repositories/` contains data access. `src/repositories/messageRepository.ts` issues workspace-scoped message queries, `src/repositories/workspaceRepository.ts` establishes tenant membership, and `src/repositories/syncRepository.ts` persists the reconnect cursor stream.

`src/lib/` contains cross-cutting infrastructure. `src/lib/auth/session.ts` manages cookie-backed sessions, `src/lib/tenancy/workspaceContext.ts` resolves the authenticated user into a workspace-scoped membership, and `src/lib/realtime/socketServer.ts` authenticates websocket clients before joining workspace rooms.

`prisma/schema.prisma` defines the tenant-aware data model, including `Workspace`, `WorkspaceMembership`, `Channel`, `DirectConversation`, `Message`, `Notification`, `Attachment`, `SyncEvent`, and `AuditLog`. `prisma/seed.ts` creates a sample workspace and users so the flows have concrete data.

`tests/` holds the purposeful guardrail tests. Examples: `tests/services/channelService.permissions.test.ts` protects RBAC and `tests/repositories/messageRepository.isolation.test.ts` protects search scoping.

Note on scope: the websocket layer fans out events that were authorized at the *workspace* level only. It does not re-check private-channel membership or DM participation per event, so "already-authorized" in the first paragraph means "the socket proved workspace membership once at subscribe time". See "Verified findings" below and `auth-and-permissions.md`.

This repository has no root `README.md`; this file is the entry point for the docs. Read it first, then follow the doc map at the end.

## Layer map

| Layer | Folder | Representative file | Rule it owns |
| --- | --- | --- | --- |
| HTTP boundary | `src/app/api/**/route.ts` | `src/app/api/workspaces/[workspaceId]/channels/[channelId]/messages/route.ts` | Resolve tenant context, parse input with zod, delegate, map errors through `handleRouteError()` |
| Server pages | `src/app/workspace/**/page.tsx` | `src/app/workspace/[workspaceId]/channel/[channelId]/page.tsx` | Same tenant context, then hand already-loaded data to the client shell |
| Tenant gate | `src/lib/tenancy/` | `src/lib/tenancy/workspaceContext.ts` (`requireWorkspaceContext()`, lines 12-34) | Session + workspace membership, or throw 401/403 |
| Policy | `src/lib/permissions/` | `src/lib/permissions/policy.ts` (lines 9-42) | Pure role/visibility predicates |
| Services | `src/services/` | `src/services/messageService.ts` | Business rules, one Prisma transaction per write, publish after commit |
| Repositories | `src/repositories/` | `src/repositories/messageRepository.ts` | Every query carries `workspaceId` |
| Realtime | `src/lib/realtime/` | `src/lib/realtime/socketServer.ts` | Socket auth, room joins, fan-out of bus events |
| Client | `src/components/`, `src/hooks/` | `src/hooks/useWorkspaceRealtime.ts` | React Query caches, socket connection, reconnect refresh |

The dependency direction is strictly downward: routes and pages import services and `workspaceContext`; services import repositories, `policy.ts`, and `realtimeBus.ts`; repositories import only `src/lib/db.ts`. `src/services/messageService.ts` is the one service that imports another service (`channelService`, line 21) so channel access rules live in one place.

## Running it (what the code requires)

There is no `.env.example` in the repo, so the required variables come from `src/lib/env.ts` lines 9-14:

- `DATABASE_URL` - must be a URL (PostgreSQL; `prisma/schema.prisma` line 10 sets `provider = "postgresql"`).
- `SESSION_SECRET` - must be at least 32 characters. It is validated but never read anywhere else in `src/` (grep finds only `src/lib/env.ts` lines 11 and 18). Sessions are random opaque tokens hashed with SHA-256, not signed, so the secret is currently dead configuration.
- `NEXT_PUBLIC_APP_NAME` (default `Workspace Wire`) and `UPLOAD_ROOT` (default `uploads`).

`env.ts` parses at import time (line 16), and `src/lib/db.ts` imports it, so any module that touches the database fails to load when these are missing - including three of the four vitest files (see `docs/learning/testing-rationale.md`).

Scripts in `package.json`:

- `dev` runs `next dev`. This does **not** start the websocket gateway, because the Socket.IO server is only attached in `server.ts` line 24.
- `dev:realtime` and `start:realtime` run `tsx server.ts`, which wraps Next in a Node HTTP server and calls `attachSocketServer()`. Use this when you want live updates. `server.ts` line 14 hard-codes `hostname = "localhost"`.
- `test` runs `vitest run`; `prisma.seed` runs `tsx prisma/seed.ts`.

Seed logins (from `prisma/seed.ts` lines 11-33): `alex@example.com` (OWNER), `sam@example.com` (ADMIN), `riley@example.com` (MEMBER), `taylor@example.com` (GUEST), all with password `Password123!`. The login form pre-fills Alex's credentials (`src/components/auth/login-form.tsx` lines 17-20). The seed creates one public channel (`announcements`), one private channel (`engineering`, members Alex/Sam/Riley), and one Alex-Riley DM.

## Verified findings (read before trusting the happy-path docs)

Each item below was confirmed by reading the cited lines. Nothing here was executed against a running server or database.

1. **Password hashes reach the browser.** `messageInclude` in `src/repositories/messageRepository.ts` lines 14-21 includes `authorMembership.user: true`, and `User` carries `passwordHash` (`prisma/schema.prisma` line 54). Every message list, message create response, thread reply list and search result (lines 140-145) therefore serializes the author's bcrypt hash. The channel and DM pages also pass these messages and `shell.conversations` (which include `participants.membership.user`, `src/repositories/directConversationRepository.ts` lines 58-68) into the `"use client"` `WorkspaceShell`, so the hashes are embedded in the server-rendered payload. Fix: replace `user: true` with `user: { select: { id: true, displayName: true } }` in each include.
2. **Sync replay and socket fan-out are workspace-wide, not channel-scoped.** `syncRepository.listEventsAfter()` (`src/repositories/syncRepository.ts` lines 29-46) filters only by `workspaceId` and cursor, and `socketServer.ts` lines 143-150 emits every bus event to the whole `workspace:<id>` room. `CHANNEL_CREATED` payloads include the private channel's `name` (`src/services/channelService.ts` lines 77-81), and `TYPING_CHANGED` payloads include `typingChannelId` / `typingConversationId` (`src/services/presenceService.ts` lines 84-96). A GUEST can learn private channel names and DM activity. Message *content* is not in any payload.
3. **Every keystroke writes a database row and triggers refetches in every connected client.** `message-composer.tsx` lines 24-27 calls `onTyping` on each change; the socket handler calls `presenceService.setTyping()` which appends a `SyncEvent` (lines 92-97); every client receiving `workspace:sync-event` calls `refreshWorkspaceQueries()` (`useWorkspaceRealtime.ts` lines 76-79), which fetches `/sync` and invalidates three query families.
4. **Error mapping gaps.** `handleRouteError()` (`src/lib/routeHandler.ts` lines 12-22) maps `ZodError` to 400 and `AppError` to its status, and everything else to 500. A malformed JSON body (`request.json()` throws `SyntaxError`) and a duplicate channel name (Prisma unique violation on `@@unique([workspaceId, name])`, schema line 121) both become `500 Unexpected server error`.
5. **Defined but never used.** `canModerateChannel()` (`policy.ts` lines 34-42) has no call sites. `useMarkChannelRead()` (`src/hooks/useChannelMessages.ts` lines 38-49) is never called, nothing calls the DM read-state PATCH from the client, and no code ever sets `Notification.isRead` to true, so the unread list only grows. `MessageKind`, `MESSAGE_DELETED` and `Message.deletedAt` exist in the schema with no writer.
6. **Sockets are never re-authorized.** The session is read once on connection (`socketServer.ts` lines 73-81) and workspace membership once on subscribe (lines 34-42). Logout (`destroyAppSession()`) and membership removal do not disconnect existing sockets.

What the code does well, also verified: membership lookup uses the compound unique key (`workspaceRepository.ts` lines 17-24); every repository query carries `workspaceId`; search pushes the access filter into SQL (`messageRepository.ts` lines 126-138) with a `"__none__"` sentinel so an empty list cannot widen to "all"; attachments can only be bound if they are unbound, uploaded by the sender, and in the same workspace (`attachmentRepository.ts` lines 30-68); realtime publishes happen after `db.$transaction` resolves in every service.

## Doc map

- `docs/architecture/domain-model.md` - entities, keys, and which fields are actually used.
- `docs/architecture/auth-and-permissions.md` - session, tenancy, the role matrix, and the socket caveats.
- `docs/architecture/request-lifecycle.md` - request-by-request traces with the real ordering, response envelope, and debugging scenarios.
- `docs/learning/guided-reading-path.md` - the order to read the code in.
- `docs/learning/flow-traces.md` - client-to-database traces with line numbers.
- `docs/learning/load-bearing-files.md` - the files where a mistake costs the most.
- `docs/learning/concepts-demonstrated.md` - concept-to-code index plus an exercise ladder.
- `docs/learning/testing-rationale.md` - what each test protects, what it needs to run, and what is missing.
- `docs/learning/build-journal.md` - the build stages, decisions, and review slices.
