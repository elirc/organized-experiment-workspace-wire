# Flow Traces

Line numbers below were checked against the source at the time of writing. Where an earlier version of a trace had steps out of order, the order now matches the code.

## Flow: Channel Message Happy Path
1. `src/components/chat/message-composer.tsx` — the Send button (lines 51-65) calls `onSend({ content, attachmentIds })`; `src/components/layout/workspace-shell.tsx` lines 135-139 route it to `sendChannelMessage.mutateAsync()` when a channel is selected
2. `src/hooks/useChannelMessages.ts` — `useSendChannelMessage()` (lines 18-36) fires `POST /api/workspaces/[workspaceId]/channels/[channelId]/messages` and on success invalidates `["channel-messages", workspaceId, channelId]`
3. `src/app/api/workspaces/[workspaceId]/channels/[channelId]/messages/route.ts` — `POST()` (lines 28-46) resolves context at line 34, then parses JSON and validates with `createChannelMessageSchema` (lines 35-36)
4. `src/lib/tenancy/workspaceContext.ts` — `requireWorkspaceContext()` (lines 12-34) verifies session and workspace membership
5. `src/services/messageService.ts` — `postChannelMessage()` (lines 73-251) checks posting rights (lines 77-79), thread rules, mentions, attachments, and sync side effects
6. `src/services/channelService.ts` — `requireChannelAccess()` (lines 114-140), called at `messageService.ts` line 81 before the transaction opens
7. `src/repositories/messageRepository.ts` — `incrementThreadReplyCount()` (lines 98-113) updates the thread root when needed, then `createMessage()` (lines 88-96) inserts the message
8. `src/repositories/notificationRepository.ts` — `createMany()` (lines 15-35) stores mention and thread notifications after the visibility filter
9. `src/repositories/syncRepository.ts` — `appendEvent()` (lines 15-27) creates the durable cursor entry; attachments are bound and the audit row is written after this, still inside the transaction
10. `src/lib/realtime/realtimeBus.ts` — `publishWorkspaceRealtimeEvent()` (lines 19-22) runs after the transaction resolves; `socketServer.ts` lines 143-150 emit `workspace:sync-event` to the whole workspace room
11. Returns `201` with `{ data: { message } }`
12. Every connected client (including the sender) receives the event in `useWorkspaceRealtime.ts` lines 76-83, calls `/sync`, and invalidates message and notification queries; the sender's own mutation already invalidated its channel query in step 2

## Flow: Private Channel Permission Rejection
1. `src/app/workspace/[workspaceId]/channel/[channelId]/page.tsx` — server page asks for `channelService.requireChannelAccess()`
2. `src/lib/tenancy/workspaceContext.ts` — `requireWorkspaceContext()` authenticates the caller into the workspace
3. `src/services/channelService.ts` — `requireChannelAccess()` loads the channel and checks visibility plus membership
4. `src/repositories/channelRepository.ts` — `findById()` fetches the channel with only the caller’s membership rows
5. `src/lib/permissions/policy.ts` — `canAccessChannel()` returns `false` for a private channel without membership
6. `src/lib/errors.ts` — `AuthorizationError` is thrown
7. Returns rejection before any message query runs: the page's `Promise.all` (lines 22-26) also calls `messageService.listChannelMessages()`, but that method calls `requireChannelAccess()` first (`messageService.ts` line 45), so the history query never executes. `workspaceService.getWorkspaceShell()` does run in parallel, which is harmless because it only returns accessible channels

Caveat: this is a server component, not a route handler, so the thrown `AuthorizationError` is not converted by `handleRouteError()`. With no `error.tsx` in `src/app`, Next renders its default error page. The `notFound()` branch at line 28 is unreachable.

## Flow: Reconnect And Message Sync
1. `src/hooks/useWorkspaceRealtime.ts` — the socket `connect` handler (lines 69-74) runs on the first connect and on every reconnect: it emits `workspace:subscribe`, then calls `refreshWorkspaceQueries()` and `refreshPresence()`
2. `src/lib/fetcher.ts` — `apiFetch()` calls `GET /api/workspaces/[workspaceId]/sync?after=[cursor]&limit=100` (hook lines 38-40); on first connect the cursor is 0
3. `src/app/api/workspaces/[workspaceId]/sync/route.ts` — `GET()` validates cursor params via `syncQuerySchema`
4. `src/lib/tenancy/workspaceContext.ts` — `requireWorkspaceContext()` proves workspace membership
5. `src/services/syncService.ts` — `syncWorkspace()` requests events and latest cursor
6. `src/repositories/syncRepository.ts` — `listEventsAfter()` and `getLatestCursor()` read the workspace-scoped event stream
7. Returns `{ data: { events, latestCursor } }`
8. `src/hooks/useWorkspaceRealtime.ts` — sets `cursorRef.current = sync.latestCursor` (line 42), discards `events`, and invalidates `channel-messages`, `direct-messages` and `notifications` for the workspace (lines 44-48)

Because the client ignores `events`, the `limit=100` page size never causes a gap: the client jumps straight to the latest cursor and refetches everything that is mounted. The cost is that every event, including typing, causes a full refetch.

## Flow: Invalid Nested Thread Transition
1. `src/hooks/useChannelMessages.ts` — `useSendChannelMessage()` accepts an optional `parentMessageId` (line 22). No component currently passes one (the composer sends only `content` and `attachmentIds`), so this flow is reachable through the API, not the UI
2. `src/app/api/workspaces/[workspaceId]/channels/[channelId]/messages/route.ts` — `POST()` validates with `createChannelMessageSchema`
3. `src/lib/tenancy/workspaceContext.ts` — `requireWorkspaceContext()` authorizes the workspace
4. `src/services/messageService.ts` — `postChannelMessage()` loads the parent message inside the transaction (lines 86-93)
5. `src/repositories/messageRepository.ts` — `findById()` (lines 75-86) returns a parent that already has `parentMessageId`
6. `src/services/messageService.ts` — throws `ConflictError("Replies must target the top-level thread message")` (lines 100-102); the transaction rolls back, so no reply count is incremented
7. `src/lib/routeHandler.ts` — `handleRouteError()` maps the conflict into an HTTP response
8. Returns `409` with `{ error: { message: "Replies must target the top-level thread message" } }`

Related branch: a `parentMessageId` that exists but belongs to another channel (or a DM, whose `channelId` is null) fails the `parentMessage.channelId !== channel.id` check at line 95 and returns 404 "Thread root not found", not 409.

## Flow: Search Only Accessible Messages
1. `src/components/chat/search-panel.tsx` — input changes call `useSearchMessages()`
2. `src/hooks/useSearchMessages.ts` — fires `GET /api/workspaces/[workspaceId]/search?query=...`
3. `src/app/api/workspaces/[workspaceId]/search/route.ts` — `GET()` validates query params with `searchMessagesSchema`
4. `src/lib/tenancy/workspaceContext.ts` — `requireWorkspaceContext()` resolves the member
5. `src/services/searchService.ts` — `searchMessages()` computes accessible channel IDs and DM IDs
6. `src/repositories/channelRepository.ts` — `listAccessibleChannels()` limits private-channel visibility
7. `src/repositories/directConversationRepository.ts` — `listForUser()` limits DM visibility
8. `src/repositories/messageRepository.ts` — `searchMessages()` searches only the accessible scoped IDs
9. Returns `200` with `{ results }`

## Flow: Websocket Workspace Subscription
1. `server.ts` — boots Next and calls `attachSocketServer()`
2. `src/lib/realtime/socketServer.ts` — `io.on("connection")` receives the socket
3. `src/lib/realtime/socketAuth.ts` — `authenticateSocket()` parses the session cookie and resolves the session
4. `src/lib/auth/session.ts` — `readAppSessionFromToken()` verifies the hashed session token
5. `src/lib/realtime/socketServer.ts` — `subscribeToWorkspace()` handles `workspace:subscribe`
6. `src/repositories/workspaceRepository.ts` — `findMembershipByWorkspaceAndUser()` verifies the user belongs to the requested workspace
7. `src/lib/realtime/socketServer.ts` — caches `{ membershipId, role }` in `socket.data.membershipByWorkspace` (lines 44-50) and joins `workspace:[workspaceId]` (line 52) only after the membership check
8. `src/services/presenceService.ts` — `setPresence()` (lines 36-69) records the member as online, appends a `PRESENCE_CHANGED` sync event, and publishes it to the room

Failure path: if `authenticateSocket()` returns null the server calls `socket.disconnect(true)` (lines 76-79). If the membership check fails, the catch at lines 86-90 emits `workspace:disconnected`, but no client code listens for that event, so the UI just never receives updates. Note the `connection` handler is `async` and registers the subscribe listener only after the session lookup resolves (line 83), so a `workspace:subscribe` emitted before that lookup finishes would be dropped; the client emits it immediately on `connect` (`useWorkspaceRealtime.ts` line 71). Not reproduced here; if subscriptions intermittently fail, check this race first.

## Flow: Typing Indicator
1. `src/components/chat/message-composer.tsx` — every textarea change (lines 24-27) calls `onTyping(value.trim().length > 0)`
2. `src/components/layout/workspace-shell.tsx` — lines 128-134 forward it to `realtime.setTyping({ isTyping, channelId, conversationId })`
3. `src/hooks/useWorkspaceRealtime.ts` — `setTyping()` (lines 131-136) emits the literal event name `"typing:update"`, which is not in `src/lib/realtime/events.ts`
4. `src/lib/realtime/socketServer.ts` — the `typing:update` handler (lines 93-117) looks up the cached membership for `payload.workspaceId` and ignores the event if the socket never subscribed
5. `src/services/presenceService.ts` — `setTyping()` (lines 71-108) updates the in-memory record, appends a `TYPING_CHANGED` `SyncEvent` row, and publishes it on the bus
6. `src/lib/realtime/socketServer.ts` — emits `typing:updated` to the room (lines 112-115); separately, the bus subscription emits `workspace:sync-event` for the same change (lines 143-150)
7. `src/hooks/useWorkspaceRealtime.ts` — `typing:updated` updates local presence (lines 102-113); `workspace:sync-event` calls `refreshWorkspaceQueries()` and, because the type is `TYPING_CHANGED`, also `refreshPresence()` (lines 76-83)
8. The shell shows "N member(s) typing" from `typingMembershipIds` (hook lines 124-130)

Each keystroke therefore costs one DB insert, two socket broadcasts, and in every connected tab one `/sync` request, one `/presence` request and a refetch of every mounted message and notification query. The typing filter at hook lines 126-129 also has an edge: when a channel is selected, `selectedConversationId` is `undefined`, and a member whose `typingConversationId` is `undefined` (never set) would match. In practice the server initializes both fields to `null`, so `null === undefined` is false and the filter works, but only by that accident.

## Flow: Attachment Upload And Bind
1. `src/components/chat/message-composer.tsx` — the hidden file input (lines 35-48) calls `uploadAttachment.mutateAsync(file)` and appends the returned ID to local state
2. `src/hooks/useUploadAttachment.ts` — posts `FormData` to `/api/workspaces/[workspaceId]/attachments` (lines 7-22)
3. `src/app/api/workspaces/[workspaceId]/attachments/route.ts` — resolves context (line 19), reads the form (lines 20-27)
4. `src/services/attachmentService.ts` — `upload()` size-checks, writes the file under the workspace folder, and creates an `Attachment` with `messageId: null` (lines 29-50)
5. On Send, the IDs travel in the message body; `messageService.postChannelMessage()` lines 203-222 (or `directMessageService.postMessage()` lines 72-90) call `findPendingByIds()` and `attachToMessage()`, which only bind rows that are unbound, uploaded by the sender's membership, and in the same workspace
6. The created `message` object returned by `createMessage()` was loaded before the bind, so its `attachments` array is empty in the 201 response; the next refetch shows them
