# Request Lifecycle

Every route under `src/app/api/workspaces/[workspaceId]/` follows the same skeleton: `await context.params`, then `requireWorkspaceContext(workspaceId)`, then parse the body or query string with zod, then call one service method, then `ok(...)`; any throw goes to `handleRouteError()`. The order matters: **authentication and membership run before validation**, so an unauthenticated request with a malformed body gets 401, not 400, and a non-member gets 403 before the body is read. (Earlier versions of this doc listed validation first; the code does not.)

## Response envelope

`src/lib/http.ts` defines both shapes:

- Success: `ok(data, init)` (lines 9-11) returns `{ "data": <data> }`. So "returns `{ message }`" below means the JSON body is `{ "data": { "message": ... } }`. `src/lib/fetcher.ts` (lines 17-33) unwraps `payload.data` for hooks.
- Failure: `fail(status, message, details)` (lines 13-23) returns `{ "error": { "message", "details" } }`.

`handleRouteError()` (`src/lib/routeHandler.ts` lines 12-22) maps errors:

| Thrown | Status | Source |
| --- | --- | --- |
| `ZodError` | 400, `details = error.flatten()` | any `.parse()` in a route |
| `AuthenticationError` | 401 | `requireAppSession()`, `authService.login()` |
| `AuthorizationError` | 403 | `requireWorkspaceContext()`, policy checks in services |
| `NotFoundError` | 404 | `requireChannelAccess()`, DM participant checks, thread-root checks |
| `ConflictError` | 409 | nested thread reply |
| `AppError(msg, 400)` | 400 | missing upload file, file over 10 MB |
| anything else | 500 "Unexpected server error" | malformed JSON (`request.json()` throws `SyntaxError`), Prisma errors such as duplicate channel name, `env.ts` parse failures |

The 500 branch does not log the error, so the cause is invisible in server output.

## Request: User posts a channel message with mentions and attachments

1. `src/app/api/workspaces/[workspaceId]/channels/[channelId]/messages/route.ts` `POST()` (lines 28-46) awaits params, then calls `requireWorkspaceContext()` (line 34)
2. `src/lib/tenancy/workspaceContext.ts` `requireWorkspaceContext()` (lines 12-34) verifies the session and resolves the workspace membership
3. Back in the route, `request.json()` (line 35) and `createChannelMessageSchema.parse()` (line 36) validate: content trimmed, 1-4000 chars, up to 5 cuid attachment IDs, optional cuid `parentMessageId` (`src/lib/validation/messageSchemas.ts` lines 9-21)
4. `src/services/messageService.ts` `postChannelMessage()` (lines 73-251) rejects GUEST via `canPostMessage()` (lines 77-79)
5. `src/services/channelService.ts` `requireChannelAccess()` (lines 114-140) is called at line 81, **outside** the transaction
6. `db.$transaction` opens (line 83). If `parentMessageId` is set: `messageRepository.findById()` loads the parent (lines 87-93), 404 if missing or in another channel (lines 95-97), 409 if the parent is itself a reply (lines 100-102), then `incrementThreadReplyCount()` (lines 105-111)
7. `messageRepository.createMessage()` writes the row (lines 114-124)
8. Mentions are extracted with `MENTION_PATTERN` (line 23, `@[<membership cuid>]`), the thread-root author is added as `THREAD_REPLY` if not already mentioned (lines 136-145), recipients who cannot see the channel are dropped (lines 147-176), and `notificationRepository.createMany()` writes the rest (lines 178-187)
9. `syncRepository.appendEvent()` writes `MESSAGE_CREATED` (lines 189-201)
10. If attachment IDs were sent, `attachmentRepository.findPendingByIds()` keeps only unbound uploads by this sender in this workspace, and `attachToMessage()` binds them (lines 203-222). Unknown or foreign IDs are silently dropped, not rejected
11. `auditRepository.write()` records `message.created` (lines 224-237); the transaction commits
12. `publishWorkspaceRealtimeEvent()` (lines 242-248) pushes the committed sync event to the in-process bus; `socketServer.ts` lines 143-150 emit it to the room
13. Returns `201` with `{ data: { message } }`; `message` includes `authorMembership.user`, which currently includes `passwordHash` (see `auth-and-permissions.md`)

## Request: Client reconnects after sleeping and asks for missed events

1. `src/app/api/workspaces/[workspaceId]/sync/route.ts` `GET()` calls `requireWorkspaceContext()` (line 19)
2. The route parses `after` and `limit` from the query string with `syncQuerySchema` (lines 21-24; `after` >= 0 default 0, `limit` 1-100 default 50, both coerced from strings)
3. `src/services/syncService.ts` `syncWorkspace()` (lines 11-28) runs `listEventsAfter()` and `getLatestCursor()` in parallel
4. `src/repositories/syncRepository.ts` `listEventsAfter()` (lines 29-46) filters `workspaceId` and `id > after`, ascending, `take: limit`; `getLatestCursor()` (lines 48-57) returns the newest row
5. Returns `200` with `{ data: { events, latestCursor } }`; `latestCursor` falls back to `after` when the workspace has no events (line 26)

Two things to know: the two reads are not in one transaction, so `latestCursor` can be newer than the last event in `events`; and the only client (`useWorkspaceRealtime.ts` lines 37-49) ignores `events` entirely and jumps its cursor to `latestCursor`. Replay is therefore "invalidate every cache", not "apply missed events".

## Request: User searches messages they can see

1. `src/app/api/workspaces/[workspaceId]/search/route.ts` `GET()` calls `requireWorkspaceContext()` (line 19)
2. The route validates `query` (trimmed, 2-120 chars) and `limit` (1-50, default 20) with `searchMessagesSchema` (lines 21-24; schema in `src/lib/validation/searchSchemas.ts` lines 9-12). A missing `query` param is `null`, which zod rejects with 400
3. `src/services/searchService.ts` `searchMessages()` (lines 13-34) loads accessible channels and the caller's DMs in parallel
4. `src/repositories/channelRepository.ts` `listAccessibleChannels()` (lines 49-87) returns public channels, channels with the caller's membership, and every channel for OWNER/ADMIN
5. `src/repositories/directConversationRepository.ts` `listForUser()` (lines 43-73) returns only conversations where the caller is a participant
6. `src/repositories/messageRepository.ts` `searchMessages()` (lines 115-154) filters by `workspaceId`, `deletedAt: null`, `normalizedContent contains query.toLowerCase()`, and the OR of the two ID lists, using `"__none__"` when a list is empty
7. Returns `200` with `{ data: { results } }`. Thread replies are included in results; each result includes `channel` or `directConversation` and the author's full user row

## Request: Guest tries to create a channel and gets rejected

1. `src/app/api/workspaces/[workspaceId]/channels/route.ts` `POST()` calls `requireWorkspaceContext()` (line 34), which resolves the guest membership
2. The route validates the body with `createChannelSchema` (line 36; `src/lib/validation/channelSchemas.ts` lines 9-19: name 2-80 chars of `[a-z0-9-]`, description up to 240, visibility `PUBLIC|PRIVATE`, up to 25 cuid `initialMemberIds`)
3. `src/services/channelService.ts` `createChannel()` calls `canCreateChannel()` (line 35) from `src/lib/permissions/policy.ts`
4. `AuthorizationError("Your role cannot create channels")` is thrown with status `403` (line 36)
5. `src/lib/routeHandler.ts` `handleRouteError()` converts it with `fail()`
6. Returns `403` with `{ error: { message: "Your role cannot create channels" } }` (`details` is undefined and dropped by JSON serialization)

Because validation runs before the service, a guest sending an invalid name gets 400, not 403.

## Request: User uploads an attachment, then sends it

1. `src/hooks/useUploadAttachment.ts` posts `FormData` with field `file` (lines 7-14), without `apiFetch` because the body is multipart
2. `src/app/api/workspaces/[workspaceId]/attachments/route.ts` `POST()` (lines 13-38) calls `requireWorkspaceContext()` (line 19) **before** reading the form data (line 20)
3. Missing or non-`File` field returns 400 (lines 23-25)
4. `src/services/attachmentService.ts` `upload()` (lines 21-51) rejects files over 10 MB (lines 30-32), sanitizes the name (line 16-18 replaces anything outside `[a-zA-Z0-9.-]` with `_`), writes to `<cwd>/<UPLOAD_ROOT>/<workspaceId>/<uuid>-<name>` (lines 35-40), and stores metadata with `messageId: null`
5. Returns `201` with `{ data: { attachment } }`; the composer keeps the ID (`message-composer.tsx` lines 45-46) and sends it in `attachmentIds` with the next message

The 10 MB check runs after `request.formData()` and `file.arrayBuffer()` have already buffered the whole upload in memory, so it protects disk, not memory. Content type is taken from the browser (`file.type`) unchecked. There is no download route, so stored files are never served back.

## Debugging scenarios

**Symptom:** the shell says "Socket recovering" forever and nothing updates live. **Where to look:** which script started the app (`package.json` `dev` versus `dev:realtime`). **Cause:** `next dev` does not run `server.ts`, so nothing listens on `/api/socket`. **Fix:** run `npm run dev:realtime`.

**Symptom:** creating `#general` a second time returns 500 "Unexpected server error". **Where to look:** `handleRouteError()` and `Channel @@unique([workspaceId, name])` (schema line 121). **Cause:** the Prisma unique-violation error is not an `AppError`. **Fix:** catch the Prisma error code for unique violations in `channelService.createChannel()` or `handleRouteError()` and throw `ConflictError`.

**Symptom:** a client sending a truncated body gets 500 instead of 400. **Where to look:** `request.json()` in each route. **Cause:** `SyntaxError` is unmapped. **Fix:** map `SyntaxError` to 400 in `handleRouteError()`.

**Symptom:** typing in the composer makes every open tab refetch messages and the `SyncEvent` table grows quickly. **Where to look:** `message-composer.tsx` lines 24-27, `socketServer.ts` lines 93-117, `presenceService.setTyping()` lines 92-104, `useWorkspaceRealtime.ts` lines 76-83. **Cause:** each keystroke appends a durable `TYPING_CHANGED` event and every sync event triggers a `/sync` fetch plus invalidation of message and notification queries. **Fix:** debounce typing on the client, and publish typing over the socket only, without a `SyncEvent` row.

**Symptom:** a user removed from the workspace still sees typing and message events. **Where to look:** `socketServer.ts` lines 29-62. **Cause:** membership is checked once at subscribe time and cached in `socket.data`. **Fix:** on membership removal, emit to the user's sockets and call `socket.leave()`, or re-check membership periodically.

**Symptom:** unread notifications never go away. **Where to look:** `notificationRepository.ts` and `Notification.isRead`. **Cause:** there is no code path that sets `isRead: true`. **Fix:** add a PATCH route and repository method scoped by `workspaceId` and `recipientMembershipId`.

**Symptom:** every vitest file except `messageSchemas.test.ts` fails at import. **Where to look:** `src/lib/env.ts` line 16 and `src/lib/db.ts` lines 16-24. **Cause:** importing any service or repository constructs the Prisma client and parses env. **Fix:** set `DATABASE_URL` and a 32+ character `SESSION_SECRET` and run `prisma generate` before `vitest run`.

**Symptom:** a server page throws instead of showing a clean 403/404 for a private channel. **Where to look:** `src/app/workspace/[workspaceId]/channel/[channelId]/page.tsx` lines 21-30. **Cause:** `requireChannelAccess()` throws `AuthorizationError`/`NotFoundError`, which pages do not catch, and there is no `error.tsx` or `not-found.tsx` in `src/app`. The `if (!channel) notFound()` at line 28 is unreachable because the service throws first. **Fix:** catch `AppError` in the page and call `notFound()` or render a forbidden state.
