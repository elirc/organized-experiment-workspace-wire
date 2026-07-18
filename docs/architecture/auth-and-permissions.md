# Auth And Permissions

Session auth is cookie-backed and database-backed. Login input is validated in `src/lib/validation/authSchemas.ts`, `src/app/api/auth/login/route.ts` calls `authService.login()` in `src/services/authService.ts`, and the session cookie plus hashed DB session are created in `src/lib/auth/session.ts` inside `createAppSession()`.

Every workspace API route resolves tenant context before touching business logic. `src/lib/tenancy/workspaceContext.ts` runs `requireWorkspaceContext(workspaceId)`, which calls `requireAppSession()` from `src/lib/auth/session.ts` and then `workspaceRepository.findMembershipByWorkspaceAndUser()` from `src/repositories/workspaceRepository.ts`. That membership lookup is the first-class tenant boundary.

Workspace-level RBAC is centralized in `src/lib/permissions/policy.ts`. `canCreateChannel()` allows `OWNER`, `ADMIN`, and `MEMBER`, while `canPostMessage()` blocks `GUEST`. `src/services/channelService.ts` uses `canCreateChannel()` inside `createChannel()`, and `src/services/messageService.ts` plus `src/services/directMessageService.ts` use `canPostMessage()` before message writes.

Channel-level authorization is explicit and separate from workspace membership. `src/services/channelService.ts` calls `channelRepository.findById()` from `src/repositories/channelRepository.ts`, then applies `canAccessChannel()` from `src/lib/permissions/policy.ts`. That second check matters because a user can belong to the workspace but still be blocked from a private channel.

Direct-message authorization is not inferred from workspace membership alone. `src/services/directMessageService.ts` calls `directConversationRepository.findByIdForUser()` from `src/repositories/directConversationRepository.ts`, which requires the caller to be a participant in the specific conversation.

Multi-tenancy applies here because the product is workspace-based. Tenant isolation is implemented through `workspaceId` on tenant-owned tables in `prisma/schema.prisma` and repeated in repository predicates such as `channelRepository.findById()`, `messageRepository.listChannelMessages()`, `messageRepository.searchMessages()`, and `notificationRepository.listUnreadForMember()`. A stronger engineer should notice that the workspace filter stays in the query even when an entity ID is globally unique, because URL-visible IDs are not a safe authorization boundary.

Websocket auth follows the same rules as REST instead of becoming a bypass path. `src/lib/realtime/socketAuth.ts` parses the `ww_session` cookie and calls `readAppSessionFromToken()` in `src/lib/auth/session.ts`. `src/lib/realtime/socketServer.ts` then resolves workspace membership with `workspaceRepository.findMembershipByWorkspaceAndUser()` before joining a socket to a workspace room.

If you wanted to add a higher-order platform tenant later, the least-invasive path would be to add a `platformTenantId` above `Workspace` in `prisma/schema.prisma`, extend `requireWorkspaceContext()` in `src/lib/tenancy/workspaceContext.ts`, and teach repositories to accept both tenant scopes. The current design is already service/repository-based, so that change would not require rewriting React components.
