# Load-Bearing Files

`prisma/schema.prisma`
What it does: Defines the tenant-aware relational model and sync/audit primitives.
What calls it: Prisma Client generation and every repository query.
What it calls: No runtime calls; it is the source model for the generated client.
What would break or become insecure if this file were wrong: Missing `workspaceId` fields or bad relations would undermine tenant isolation and message integrity.
What a junior engineer would likely miswrite here: Omitting read-state or sync-event tables and trying to bolt them on later from UI behavior.

`src/lib/auth/session.ts`
What it does: Creates and verifies cookie-backed hashed sessions.
What calls it: `src/services/authService.ts`, `src/lib/tenancy/workspaceContext.ts`, and `src/lib/realtime/socketAuth.ts`.
What it calls: `src/repositories/sessionRepository.ts`.
What would break or become insecure if this file were wrong: Session hijacking, stale-session acceptance, or broken websocket auth.
What a junior engineer would likely miswrite here: Storing raw tokens in the database or skipping expiry checks.

`src/lib/tenancy/workspaceContext.ts`
What it does: Turns an authenticated user into a workspace-scoped membership.
What calls it: Every workspace API route and workspace page.
What it calls: `src/lib/auth/session.ts` and `src/repositories/workspaceRepository.ts`.
What would break or become insecure if this file were wrong: Cross-workspace reads and writes would become possible.
What a junior engineer would likely miswrite here: Verifying login but not the workspace membership tied to the route param.

`src/services/channelService.ts`
What it does: Owns channel creation, private-channel access, audit logging, and sync-event fanout.
What calls it: `src/app/api/workspaces/[workspaceId]/channels/route.ts` and `src/app/workspace/[workspaceId]/channel/[channelId]/page.tsx`.
What it calls: `src/lib/permissions/policy.ts`, `src/repositories/channelRepository.ts`, `src/repositories/auditRepository.ts`, and `src/repositories/syncRepository.ts`.
What would break or become insecure if this file were wrong: Private channels could leak or unauthorized members could create channels.
What a junior engineer would likely miswrite here: Checking only workspace role and forgetting the private-channel membership rule.

`src/services/messageService.ts`
What it does: Coordinates channel-message writes, threading rules, notifications, attachments, read state, audit, and sync.
What calls it: `src/app/api/workspaces/[workspaceId]/channels/[channelId]/messages/route.ts` and `src/app/api/workspaces/[workspaceId]/channels/[channelId]/threads/[threadMessageId]/route.ts`.
What it calls: `src/services/channelService.ts` plus message, attachment, notification, audit, sync, and workspace repositories.
What would break or become insecure if this file were wrong: Thread rules, mentions, read-state consistency, and reconnect behavior would all drift.
What a junior engineer would likely miswrite here: Splitting side effects across multiple non-transactional calls.

`src/repositories/messageRepository.ts`
What it does: Issues the most sensitive workspace-scoped queries in the app.
What calls it: `src/services/messageService.ts`, `src/services/directMessageService.ts`, and `src/services/searchService.ts`.
What it calls: Prisma via `src/lib/db.ts`.
What would break or become insecure if this file were wrong: Search and history reads could return private or cross-tenant content.
What a junior engineer would likely miswrite here: Reusing the same query shape for channels and DMs without honoring their different visibility boundaries.

`src/lib/realtime/socketServer.ts`
What it does: Authenticates sockets, authorizes workspace subscriptions, and fans out live events.
What calls it: `server.ts`.
What it calls: `src/lib/realtime/socketAuth.ts`, `src/repositories/workspaceRepository.ts`, and `src/services/presenceService.ts`.
What would break or become insecure if this file were wrong: Any authenticated user could subscribe to arbitrary workspace rooms.
What a junior engineer would likely miswrite here: Joining rooms on client-supplied workspace IDs without server verification.

`src/hooks/useWorkspaceRealtime.ts`
What it does: Reconciles websocket delivery with REST-based replay after reconnect.
What calls it: `src/components/layout/workspace-shell.tsx`.
What it calls: `src/lib/realtime/events.ts` and `/api/workspaces/[workspaceId]/sync`.
What would break or become insecure if this file were wrong: Users would miss messages after reconnect or see stale unread state.
What a junior engineer would likely miswrite here: Trusting a dropped websocket connection to recover itself without replay.
