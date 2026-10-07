# Guided Reading Path

## Step 1 — prisma/schema.prisma
**Why read this:** It defines the tenant boundary and the core product entities.
**What to look for:** `workspaceId` on tenant-owned tables, thread self-relations on `Message`, and `SyncEvent` for reconnect.
**What to trace:** `src/repositories/workspaceRepository.ts`, `src/repositories/messageRepository.ts`, and `src/services/messageService.ts`.
**What a junior would likely miss:** Why globally unique IDs are not enough to remove workspace filters.
**Line anchors:** `User.passwordHash` line 54, `WorkspaceMembership @@unique([workspaceId, userId])` line 104, `ChannelMembership` compound FK line 132, `Message` thread self-relation lines 182-183, `SyncEvent` autoincrement cursor line 254.
**Check:** name one field on `User` that must never leave the server, and find a repository include that currently sends it anyway (`messageRepository.ts` line 17).

## Step 2 — src/lib/auth/session.ts
**Why read this:** It is the start of every authenticated request.
**What to look for:** Token hashing, cookie lifecycle, and `requireAppSession()`.
**What to trace:** Called by `src/lib/tenancy/workspaceContext.ts` and `src/lib/realtime/socketAuth.ts`; calls `src/repositories/sessionRepository.ts`.
**What a junior would likely miss:** The raw session token is never stored in the database.
**Line anchors:** `createAppSession()` lines 32-51, `readAppSessionFromToken()` lines 71-95, `requireAppSession()` lines 97-105. Also called by `src/app/page.tsx` (line 7, `readAppSession()`) and `src/app/api/auth/logout/route.ts` (`destroyAppSession()`).
**Check:** explain why the `safeTokenMatch()` branch at line 83 can never throw for a row that `findActiveByTokenHash()` returned, and what actually enforces expiry (`sessionRepository.ts` lines 16-21).

## Step 3 — src/lib/tenancy/workspaceContext.ts
**Why read this:** This is the actual multi-tenant gate.
**What to look for:** `requireWorkspaceContext()` and the membership lookup.
**What to trace:** Called by every workspace API route and workspace page; calls `src/repositories/workspaceRepository.ts`.
**What a junior would likely miss:** Authenticated does not mean authorized for the workspace in the URL.
**Line anchors:** session lookup line 13, membership lookup lines 14-17, 403 at lines 20-22.
**Check:** every route file under `src/app/api/workspaces/` calls this function before reading the request body. Confirm it by grep, then confirm that all three pages under `src/app/workspace/[workspaceId]/` call it too. (`src/app/page.tsx` is not workspace-scoped and uses `workspaceRepository.listForUser()` instead.)

## Step 4 — src/lib/permissions/policy.ts
**Why read this:** It centralizes named authorization rules.
**What to look for:** `canCreateChannel()`, `canAccessChannel()`, and `canPostMessage()`.
**What to trace:** Used by `src/services/channelService.ts`, `src/services/messageService.ts`, and `src/services/directMessageService.ts` (`canPostMessage()` at line 46). `canModerateChannel()` (lines 34-42) has no caller.
**What a junior would likely miss:** Private-channel access is a second boundary on top of workspace membership.
**Check:** reproduce the role matrix in `docs/architecture/auth-and-permissions.md` from the code alone, then grep for each function name and count call sites outside `policy.ts` (expected: `canCreateChannel` 1, `canPostMessage` 2, `canAccessChannel` 1, `canModerateChannel` 0).

## Step 5 — src/repositories/workspaceRepository.ts
**Why read this:** It shows how tenant context is resolved and reused.
**What to look for:** `findMembershipByWorkspaceAndUser()` and the inline tenant-scoping comments.
**What to trace:** Called by `src/lib/tenancy/workspaceContext.ts`, `src/lib/realtime/socketServer.ts`, `src/services/channelService.ts`, `src/services/messageService.ts`, `src/services/workspaceService.ts`, and `src/app/page.tsx`.
**What a junior would likely miss:** Membership lookup is itself part of authorization, not a neutral data read.
**Check:** `listForUser()` (lines 32-44) is the only method here without a `workspaceId` filter. Explain why that is correct for its one caller (the home redirect) and what would go wrong if a workspace-scoped page used it.

## Step 6 — src/services/channelService.ts
**Why read this:** It is a compact example of service-layer ownership over permissions, audit, and sync.
**What to look for:** `createChannel()` and `requireChannelAccess()`.
**What to trace:** Called by `src/app/api/workspaces/[workspaceId]/channels/route.ts`; calls repositories plus `src/lib/realtime/realtimeBus.ts`.
**What a junior would likely miss:** The transaction returns the sync event so live fanout happens only after commit.
**Line anchors:** policy check lines 35-37, transaction lines 39-101, member filtering lines 40-43, sync event with the channel name lines 72-84, publish after commit lines 103-109, `requireChannelAccess()` lines 114-140.
**Check:** the `CHANNEL_CREATED` payload includes `name` even for PRIVATE channels, and the event is published to the whole workspace room. Who can see the name of a private channel at the moment it is created?

## Step 7 — src/repositories/messageRepository.ts
**Why read this:** This is the densest repository in the app and the clearest repository-pattern example.
**What to look for:** Separate query shapes for channel messages, threads, DMs, search, and read state.
**What to trace:** Called by `src/services/messageService.ts`, `src/services/directMessageService.ts`, and `src/services/searchService.ts`.
**What a junior would likely miss:** Search scoping belongs in the DB query, not in-memory filtering after fetch.
**Line anchors:** `messageInclude` lines 14-21, `searchMessages()` lines 115-154 with the `"__none__"` sentinel at lines 130 and 135.
**Check:** explain what Prisma would do with `channelId: { in: [] }` inside an `OR`, and why the sentinel avoids having to reason about it. Then find which `include` in this file returns `passwordHash`.

## Step 8 — src/services/messageService.ts
**Why read this:** Most of the real backend thinking in the app lives here.
**What to look for:** `postChannelMessage()`, thread-root enforcement, notification generation, attachment binding, and sync-event publication.
**What to trace:** Called by `src/app/api/workspaces/[workspaceId]/channels/[channelId]/messages/route.ts`; calls channel, message, notification, attachment, sync, and audit repositories.
**What a junior would likely miss:** The transaction boundary exists to keep message state, unread side effects, and reconnect cursors consistent.
**Line anchors:** guest block lines 77-79, channel access line 81 (before the transaction), transaction lines 83-240, nested-reply conflict lines 100-102, notification visibility filter lines 147-184, sync event lines 189-201, attachments lines 203-222, audit lines 224-237, publish lines 242-248.
**Check:** list the side effects in the order the code performs them. (Thread count, message, notifications, sync event, attachments, audit.) Then name the two steps that run outside the transaction (the channel access check before it, the realtime publish after it) and say which of the two placements is intentional.

## Step 9 — src/services/directMessageService.ts
**Why read this:** It shows how similar features still deserve separate authorization paths.
**What to look for:** `findByIdForUser()` usage before DM reads and writes.
**What to trace:** Called by `src/app/api/workspaces/[workspaceId]/dms/[conversationId]/messages/route.ts`; calls `src/repositories/directConversationRepository.ts` and `src/repositories/messageRepository.ts`.
**What a junior would likely miss:** DMs are not just “channels with fewer people.”
**Line anchors:** `listMessages()` lines 22-40, `postMessage()` lines 42-117, `markConversationRead()` lines 119-169. Each starts with `findByIdForUser()`.
**Check:** compare with `messageService.postChannelMessage()` and list what the DM path does not do: no mentions, no notifications, no audit row, and the participant check runs outside the transaction.

## Step 10 — src/lib/realtime/socketServer.ts
**Why read this:** It is the bridge between durable backend state and live updates.
**What to look for:** Socket auth, workspace room joins, and the membership check in `subscribeToWorkspace()`.
**What to trace:** Called by `server.ts`; calls `src/lib/realtime/socketAuth.ts`, `src/repositories/workspaceRepository.ts`, and `src/services/presenceService.ts`.
**What a junior would likely miss:** Room subscription is an authorization decision, not a transport detail.
**Line anchors:** `subscribeToWorkspace()` lines 29-62, CORS lines 65-71, handshake auth lines 73-81, typing handler lines 93-117, disconnect handler lines 119-140, bus fan-out lines 143-150.
**Check:** the room join is authorized, but what is delivered to the room is not filtered further. Name two event payloads that reveal private-channel or DM activity to a GUEST, and say what happens to an already-joined socket after the user logs out.

## Step 11 — src/hooks/useWorkspaceRealtime.ts
**Why read this:** It shows the client-side half of reconnect handling.
**What to look for:** The websocket connection plus the REST sync replay via `/api/workspaces/[workspaceId]/sync`.
**What to trace:** Called by `src/components/layout/workspace-shell.tsx`; calls `src/lib/realtime/events.ts`, the sync endpoint, and the presence endpoint.
**What a junior would likely miss:** Live updates and replay are complementary, not competing patterns.
**Line anchors:** `refreshWorkspaceQueries()` lines 37-49, `refreshPresence()` lines 51-59, socket setup and handlers lines 61-119, `setTyping()` lines 131-136.
**Check:** the effect's dependency array (line 119) lists `refreshWorkspaceQueries`, which comes from `useEffectEvent`. React's guidance is that effect events must not be effect dependencies, because their identity is not meant to be stable. Predict what happens to the socket if that function changes identity on each render, then verify in a browser by counting socket connections in the network tab. (Not verified during this documentation pass.)

## Step 12 — src/app/api/workspaces/[workspaceId]/channels/[channelId]/messages/route.ts
**Why read this:** It is the cleanest HTTP boundary example in the project.
**What to look for:** Thin route design: resolve context, parse, delegate, map errors. (Context resolution comes first: `requireWorkspaceContext()` at line 34 runs before `request.json()` at line 35.)
**What to trace:** Called by `src/hooks/useChannelMessages.ts`; calls `src/lib/validation/messageSchemas.ts`, `src/lib/tenancy/workspaceContext.ts`, and `src/services/messageService.ts`.
**What a junior would likely miss:** Route handlers should coordinate boundaries, not own business logic.
**Check:** send (mentally) a body that is not valid JSON. Which line throws, what does `handleRouteError()` return, and is that the status a client should see?

## Step 13 — src/components/layout/workspace-shell.tsx
**Why read this:** It shows how a rich UI can stay thin when the backend boundaries are strong.
**What to look for:** The shell composes hooks and passes events; it does not decide who is allowed to do what.
**What to trace:** Called by both workspace pages; calls the message, notification, and realtime hooks plus `src/components/chat/*`.
**What a junior would likely miss:** State-heavy UI is not an excuse to move authorization or workflow logic into React components.
**Line anchors:** `"use client"` line 1, props lines 35-44, hook wiring lines 45-65, message source selection lines 67-69, composer wiring lines 126-140.
**Check:** because this is a client component, every prop is serialized into the page payload. Which prop carries user rows from the server, and what field on those rows should not be there?

## After the path

Once you have read all thirteen steps, read `docs/architecture/request-lifecycle.md` "Debugging scenarios" and try to predict each cause before reading it. Then do the exercise ladder at the end of `docs/learning/concepts-demonstrated.md`.
