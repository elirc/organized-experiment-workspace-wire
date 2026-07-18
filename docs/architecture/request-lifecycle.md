# Request Lifecycle

Request: User posts a channel message with mentions and attachments
1. `src/app/api/workspaces/[workspaceId]/channels/[channelId]/messages/route.ts` — parses JSON and validates it with `createChannelMessageSchema`
2. `src/lib/tenancy/workspaceContext.ts` — `requireWorkspaceContext()` verifies the session and resolves the workspace membership
3. `src/services/messageService.ts` — `postChannelMessage()` checks posting permissions, validates thread rules, computes mention notifications, and coordinates side effects in one transaction
4. `src/services/channelService.ts` — `requireChannelAccess()` enforces private-channel visibility before the message write
5. `src/repositories/messageRepository.ts` — `createMessage()` writes the message row, `incrementThreadReplyCount()` updates the thread root when needed
6. `src/repositories/attachmentRepository.ts` — `findPendingByIds()` plus `attachToMessage()` bind uploaded files to the message
7. `src/repositories/notificationRepository.ts` — `createMany()` stores mention and thread-reply notifications
8. `src/repositories/syncRepository.ts` — `appendEvent()` creates the durable reconnect cursor
9. Returns `201` with `{ message }`

Request: Client reconnects after sleeping and asks for missed events
1. `src/app/api/workspaces/[workspaceId]/sync/route.ts` — parses `after` and `limit` with `syncQuerySchema`
2. `src/lib/tenancy/workspaceContext.ts` — `requireWorkspaceContext()` proves the caller still belongs to the workspace
3. `src/services/syncService.ts` — `syncWorkspace()` requests both the bounded event page and latest cursor
4. `src/repositories/syncRepository.ts` — `listEventsAfter()` and `getLatestCursor()` issue workspace-scoped event reads
5. Returns `200` with `{ events, latestCursor }`

Request: User searches messages they can see
1. `src/app/api/workspaces/[workspaceId]/search/route.ts` — validates query params with `searchMessagesSchema`
2. `src/lib/tenancy/workspaceContext.ts` — `requireWorkspaceContext()` resolves the caller’s membership
3. `src/services/searchService.ts` — `searchMessages()` computes the allowed channel IDs and DM IDs for this caller
4. `src/repositories/channelRepository.ts` — `listAccessibleChannels()` returns only public or explicitly joined private channels
5. `src/repositories/directConversationRepository.ts` — `listForUser()` returns only conversations where the caller is a participant
6. `src/repositories/messageRepository.ts` — `searchMessages()` performs the workspace-scoped filtered search
7. Returns `200` with `{ results }`

Request: Guest tries to create a channel and gets rejected
1. `src/app/api/workspaces/[workspaceId]/channels/route.ts` — validates the create payload with `createChannelSchema`
2. `src/lib/tenancy/workspaceContext.ts` — `requireWorkspaceContext()` authenticates and resolves the guest membership
3. `src/services/channelService.ts` — `createChannel()` calls `canCreateChannel()` from `src/lib/permissions/policy.ts`
4. `src/lib/errors.ts` — `AuthorizationError` is thrown with status `403`
5. `src/lib/routeHandler.ts` — `handleRouteError()` converts that domain error into a JSON HTTP response
6. Returns `403` with `{ error: { message } }`
