# Auth And Permissions

Session auth is cookie-backed and database-backed. Login input is validated in `src/lib/validation/authSchemas.ts`, `src/app/api/auth/login/route.ts` calls `authService.login()` in `src/services/authService.ts`, and the session cookie plus hashed DB session are created in `src/lib/auth/session.ts` inside `createAppSession()`.

Every workspace API route resolves tenant context before touching business logic. `src/lib/tenancy/workspaceContext.ts` runs `requireWorkspaceContext(workspaceId)`, which calls `requireAppSession()` from `src/lib/auth/session.ts` and then `workspaceRepository.findMembershipByWorkspaceAndUser()` from `src/repositories/workspaceRepository.ts`. That membership lookup is the first-class tenant boundary.

Workspace-level RBAC is centralized in `src/lib/permissions/policy.ts`. `canCreateChannel()` allows `OWNER`, `ADMIN`, and `MEMBER`, while `canPostMessage()` blocks `GUEST`. `src/services/channelService.ts` uses `canCreateChannel()` inside `createChannel()`, and `src/services/messageService.ts` plus `src/services/directMessageService.ts` use `canPostMessage()` before message writes.

Channel-level authorization is explicit and separate from workspace membership. `src/services/channelService.ts` calls `channelRepository.findById()` from `src/repositories/channelRepository.ts`, then applies `canAccessChannel()` from `src/lib/permissions/policy.ts`. That second check matters because a user can belong to the workspace but still be blocked from a private channel.

Direct-message authorization is not inferred from workspace membership alone. `src/services/directMessageService.ts` calls `directConversationRepository.findByIdForUser()` from `src/repositories/directConversationRepository.ts`, which requires the caller to be a participant in the specific conversation.

Multi-tenancy applies here because the product is workspace-based. Tenant isolation is implemented through `workspaceId` on tenant-owned tables in `prisma/schema.prisma` and repeated in repository predicates such as `channelRepository.findById()`, `messageRepository.listChannelMessages()`, `messageRepository.searchMessages()`, and `notificationRepository.listUnreadForMember()`. A stronger engineer should notice that the workspace filter stays in the query even when an entity ID is globally unique, because URL-visible IDs are not a safe authorization boundary.

Websocket auth reuses the REST session rules for the *handshake* and the *room join*, but not for each delivered event. `src/lib/realtime/socketAuth.ts` (lines 12-18) parses the `ww_session` cookie and calls `readAppSessionFromToken()` in `src/lib/auth/session.ts`. `src/lib/realtime/socketServer.ts` then resolves workspace membership with `workspaceRepository.findMembershipByWorkspaceAndUser()` (lines 34-42) before joining a socket to a workspace room (line 52). After that, every bus event for the workspace is emitted to the whole room (lines 143-150) with no private-channel or DM-participant filter - see "Where the boundary leaks" below.

If you wanted to add a higher-order platform tenant later, the least-invasive path would be to add a `platformTenantId` above `Workspace` in `prisma/schema.prisma`, extend `requireWorkspaceContext()` in `src/lib/tenancy/workspaceContext.ts`, and teach repositories to accept both tenant scopes. The current design is already service/repository-based, so that change would not require rewriting React components.

## Session mechanics, line by line (`src/lib/auth/session.ts`)

- Cookie name `ww_session` (line 14), lifetime 7 days (line 15).
- `createAppSession()` (lines 32-51) generates 32 random bytes as hex (line 33), stores only `sha256(token)` via `sessionRepository.create()` (lines 37-41), and sets the raw token as an `httpOnly`, `sameSite: "lax"`, `path: "/"` cookie that is `secure` only in production (lines 44-50).
- `readAppSessionFromToken()` (lines 71-95) hashes the presented token and calls `sessionRepository.findActiveByTokenHash()`, which also filters `expiresAt > now` (`src/repositories/sessionRepository.ts` lines 14-26). The `safeTokenMatch()` re-check at line 83 compares the stored hash with a freshly computed hash of the same token; because the row was already found by exact equality on that hash, this branch cannot fail in practice. It is defensive, not load-bearing.
- `destroyAppSession()` (lines 53-62) deletes the DB row and the cookie. It does not touch open websocket connections.
- `requireAppSession()` (lines 97-105) throws `AuthenticationError` (401).

The session cookie is an opaque random token, not a signed payload, so there is no "unsigned cookie" weakness: forging one requires guessing 256 bits. The flip side is that `SESSION_SECRET` (`src/lib/env.ts` line 11) is required at startup but never used.

There is no header-based identity anywhere: no route reads `x-user-id`, `x-role` or similar, there is no `middleware.ts`, and there is no dev fallback user. A request without the cookie fails in `requireAppSession()`.

Login (`src/services/authService.ts` lines 13-34) lowercases the email, returns the same "Invalid email or password" for unknown email and bad password, and compares with bcrypt (12 rounds, `src/lib/auth/password.ts` line 9). There is no rate limiting or lockout. The unknown-email branch returns before running bcrypt, so response timing still distinguishes the two cases even though the message does not.

## Role matrix (verified)

The four predicates in `src/lib/permissions/policy.ts` were copied into a scratch `.mjs` file and run with `node --test` (Node 22.16); the matrix below is the asserted output.

| Predicate | OWNER | ADMIN | MEMBER | GUEST |
| --- | --- | --- | --- | --- |
| `canCreateChannel(role)` (lines 9-11) | yes | yes | yes | no |
| `canPostMessage(role)` (lines 17-19) | yes | yes | yes | no |
| `canAccessChannel` on PUBLIC | yes | yes | yes | yes |
| `canAccessChannel` on PRIVATE, no channel membership (lines 21-32) | yes | yes | no | no |
| `canAccessChannel` on PRIVATE, with channel membership | yes | yes | yes | yes |
| `canModerateChannel` (lines 34-42) | yes | yes | only if channel `MODERATOR` | only if channel `MODERATOR` |

Call sites (grep-verified): `canCreateChannel` in `channelService.createChannel()` line 35; `canPostMessage` in `messageService.postChannelMessage()` line 77 and `directMessageService.postMessage()` line 46; `canAccessChannel` in `channelService.requireChannelAccess()` lines 128-132. `canModerateChannel` has **no call sites** - there is no moderation feature yet, so the function is a placeholder, not a guard. Also note the header comment of `policy.ts` says it is called by `workspaceContext.ts`; it is not.

Owners and admins can read every private channel even without a `ChannelMembership` row. That rule is implemented twice and the two copies must stay in sync: once in `canAccessChannel()` and once in the query in `channelRepository.listAccessibleChannels()` (lines 61-63), which adds an "all channels" branch for OWNER/ADMIN. A third copy lives in the notification filter in `messageService.ts` lines 147-169.

## Where the boundary leaks (confirmed by reading code)

1. **Password hashes in API and page payloads.** `src/repositories/messageRepository.ts` lines 14-21 (`authorMembership: { include: { user: true } }`) and lines 140-145 (search), plus `src/repositories/directConversationRepository.ts` lines 29-38 and 58-68, include the full `User` row, which has `passwordHash` (`prisma/schema.prisma` line 54). Any member who can read a message receives its author's bcrypt hash. Fix with an explicit `select`.
2. **Sync replay is not filtered by channel or DM.** `GET /api/workspaces/[workspaceId]/sync` calls `syncService.syncWorkspace()` which calls `syncRepository.listEventsAfter()` with only `workspaceId` and `after`. Events include `CHANNEL_CREATED` with the private channel name (`channelService.ts` lines 77-81), `MESSAGE_CREATED` with `channelId` or `directConversationId` (`messageService.ts` lines 194-198, `directMessageService.ts` lines 97-100), and `READ_STATE_UPDATED` with the reader's `membershipId` as `entityId`. A GUEST calling `/sync?after=0` sees all of them. The scratch test models this filter and asserts that a private channel name is returned to any member while other tenants' events are excluded.
3. **Socket fan-out mirrors the same leak in real time** (`socketServer.ts` lines 143-150) and the `typing:updated` broadcast (lines 112-115) carries the full presence record, including `typingChannelId` and `typingConversationId`.
4. **Presence snapshot.** `GET /presence` (`src/app/api/workspaces/[workspaceId]/presence/route.ts` lines 21-34) returns every member's typing target, including DM conversation IDs.
5. **Typing targets are not authorized.** Both the socket handler (`socketServer.ts` lines 93-117) and `POST /presence` (lines 36-64) accept any `channelId` / `conversationId` without checking access. The impact is spoofed "typing" indicators, not data access.
6. **No socket re-authorization.** A socket that subscribed keeps receiving room events after logout or after its membership is deleted, until it disconnects. `socket.data.membershipByWorkspace` (lines 44-50) is a cache that is never invalidated.
7. **CORS reflects any origin with credentials** (`socketServer.ts` lines 65-71: `origin: true, credentials: true`). The `sameSite: "lax"` cookie stops browsers from sending the session on cross-site handshakes, which is what keeps this from being cross-site websocket hijacking; a same-site sibling origin would still be accepted. Treat this as a hardening item, not a demonstrated exploit.
8. **403 versus 404 reveals private channel existence.** `requireChannelAccess()` returns 404 for an unknown ID (line 125) and 403 for a private channel you cannot open (line 136).

What holds: a guessed workspace ID returns 403 "You are not a member of this workspace" whether or not it exists (`workspaceContext.ts` lines 20-22), so workspace IDs are not an existence oracle. DM reads, posts and read-state writes all go through `findByIdForUser()` with the participant filter (`directMessageService.ts` lines 23-31, 50-58, 123-131). Mention notifications cannot target outsiders (filter verified in the scratch test; see `messageService.ts` lines 172-184).

## Exercises

Goal: prove the tenant gate. **Check:** in `workspaceContext.ts`, identify which line turns "logged in" into "member of this workspace", and explain why a nonexistent workspace ID and a real one you do not belong to produce the same response.

Goal: find every place the "OWNER/ADMIN see private channels" rule is encoded. **Check:** you list `policy.ts` line 31, `channelRepository.ts` lines 61-63, and `messageService.ts` lines 148-155, and can describe the bug if only one is changed.

Goal: close the password-hash leak. **Check:** after your change, `grep -rn "user: true" src/repositories` returns nothing, and `MessageList` (`src/components/chat/message-list.tsx` lines 8-12) still renders `displayName`.

Goal: scope sync replay. **Check:** design (on paper or in code) a filter for `listEventsAfter()` that hides `CHANNEL_CREATED` / `MESSAGE_CREATED` events for private channels and DMs the caller cannot access, reusing `listAccessibleChannels()` and `directConversationRepository.listForUser()` as `searchService.ts` does. State what happens to the cursor when filtered events are skipped (the cursor must still advance past them).

Goal: wire the unused guard. **Check:** pick a moderation action (for example deleting a message by setting `deletedAt`), call `canModerateChannel()` from a service, and confirm by grep that it now has a call site outside `policy.ts`.
