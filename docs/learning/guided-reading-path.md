# Guided Reading Path

## Step 1 — prisma/schema.prisma
**Why read this:** It defines the tenant boundary and the core product entities.
**What to look for:** `workspaceId` on tenant-owned tables, thread self-relations on `Message`, and `SyncEvent` for reconnect.
**What to trace:** `src/repositories/workspaceRepository.ts`, `src/repositories/messageRepository.ts`, and `src/services/messageService.ts`.
**What a junior would likely miss:** Why globally unique IDs are not enough to remove workspace filters.

## Step 2 — src/lib/auth/session.ts
**Why read this:** It is the start of every authenticated request.
**What to look for:** Token hashing, cookie lifecycle, and `requireAppSession()`.
**What to trace:** Called by `src/lib/tenancy/workspaceContext.ts` and `src/lib/realtime/socketAuth.ts`; calls `src/repositories/sessionRepository.ts`.
**What a junior would likely miss:** The raw session token is never stored in the database.

## Step 3 — src/lib/tenancy/workspaceContext.ts
**Why read this:** This is the actual multi-tenant gate.
**What to look for:** `requireWorkspaceContext()` and the membership lookup.
**What to trace:** Called by every workspace API route and workspace page; calls `src/repositories/workspaceRepository.ts`.
**What a junior would likely miss:** Authenticated does not mean authorized for the workspace in the URL.

## Step 4 — src/lib/permissions/policy.ts
**Why read this:** It centralizes named authorization rules.
**What to look for:** `canCreateChannel()`, `canAccessChannel()`, and `canPostMessage()`.
**What to trace:** Used by `src/services/channelService.ts` and `src/services/messageService.ts`.
**What a junior would likely miss:** Private-channel access is a second boundary on top of workspace membership.

## Step 5 — src/repositories/workspaceRepository.ts
**Why read this:** It shows how tenant context is resolved and reused.
**What to look for:** `findMembershipByWorkspaceAndUser()` and the inline tenant-scoping comments.
**What to trace:** Called by `src/lib/tenancy/workspaceContext.ts`, `src/services/channelService.ts`, and `src/services/workspaceService.ts`.
**What a junior would likely miss:** Membership lookup is itself part of authorization, not a neutral data read.

## Step 6 — src/services/channelService.ts
**Why read this:** It is a compact example of service-layer ownership over permissions, audit, and sync.
**What to look for:** `createChannel()` and `requireChannelAccess()`.
**What to trace:** Called by `src/app/api/workspaces/[workspaceId]/channels/route.ts`; calls repositories plus `src/lib/realtime/realtimeBus.ts`.
**What a junior would likely miss:** The transaction returns the sync event so live fanout happens only after commit.

## Step 7 — src/repositories/messageRepository.ts
**Why read this:** This is the densest repository in the app and the clearest repository-pattern example.
**What to look for:** Separate query shapes for channel messages, threads, DMs, search, and read state.
**What to trace:** Called by `src/services/messageService.ts`, `src/services/directMessageService.ts`, and `src/services/searchService.ts`.
**What a junior would likely miss:** Search scoping belongs in the DB query, not in-memory filtering after fetch.

## Step 8 — src/services/messageService.ts
**Why read this:** Most of the real backend thinking in the app lives here.
**What to look for:** `postChannelMessage()`, thread-root enforcement, notification generation, attachment binding, and sync-event publication.
**What to trace:** Called by `src/app/api/workspaces/[workspaceId]/channels/[channelId]/messages/route.ts`; calls channel, message, notification, attachment, sync, and audit repositories.
**What a junior would likely miss:** The transaction boundary exists to keep message state, unread side effects, and reconnect cursors consistent.

## Step 9 — src/services/directMessageService.ts
**Why read this:** It shows how similar features still deserve separate authorization paths.
**What to look for:** `findByIdForUser()` usage before DM reads and writes.
**What to trace:** Called by `src/app/api/workspaces/[workspaceId]/dms/[conversationId]/messages/route.ts`; calls `src/repositories/directConversationRepository.ts` and `src/repositories/messageRepository.ts`.
**What a junior would likely miss:** DMs are not just “channels with fewer people.”

## Step 10 — src/lib/realtime/socketServer.ts
**Why read this:** It is the bridge between durable backend state and live updates.
**What to look for:** Socket auth, workspace room joins, and the membership check in `subscribeToWorkspace()`.
**What to trace:** Called by `server.ts`; calls `src/lib/realtime/socketAuth.ts`, `src/repositories/workspaceRepository.ts`, and `src/services/presenceService.ts`.
**What a junior would likely miss:** Room subscription is an authorization decision, not a transport detail.

## Step 11 — src/hooks/useWorkspaceRealtime.ts
**Why read this:** It shows the client-side half of reconnect handling.
**What to look for:** The websocket connection plus the REST sync replay via `/api/workspaces/[workspaceId]/sync`.
**What to trace:** Called by `src/components/layout/workspace-shell.tsx`; calls `src/lib/realtime/events.ts` and the sync endpoint.
**What a junior would likely miss:** Live updates and replay are complementary, not competing patterns.

## Step 12 — src/app/api/workspaces/[workspaceId]/channels/[channelId]/messages/route.ts
**Why read this:** It is the cleanest HTTP boundary example in the project.
**What to look for:** Thin route design: parse, resolve context, delegate, map errors.
**What to trace:** Called by `src/hooks/useChannelMessages.ts`; calls `src/lib/validation/messageSchemas.ts`, `src/lib/tenancy/workspaceContext.ts`, and `src/services/messageService.ts`.
**What a junior would likely miss:** Route handlers should coordinate boundaries, not own business logic.

## Step 13 — src/components/layout/workspace-shell.tsx
**Why read this:** It shows how a rich UI can stay thin when the backend boundaries are strong.
**What to look for:** The shell composes hooks and passes events; it does not decide who is allowed to do what.
**What to trace:** Called by both workspace pages; calls the message, notification, and realtime hooks plus `src/components/chat/*`.
**What a junior would likely miss:** State-heavy UI is not an excuse to move authorization or workflow logic into React components.
