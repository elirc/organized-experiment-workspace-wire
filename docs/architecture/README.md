# Architecture Overview

Workspace Wire is a Slack-like messaging platform built around a strict server-side boundary: route handlers validate input, services apply business rules, repositories own database queries, and the websocket layer only fans out already-authorized workspace events. The top-level shape is meant to be easy to read as a backend-oriented product app rather than a tutorial scaffold.

`src/app/` contains the UI routes and REST handlers. Examples: `src/app/workspace/[workspaceId]/channel/[channelId]/page.tsx` server-renders an authorized channel view, while `src/app/api/workspaces/[workspaceId]/channels/[channelId]/messages/route.ts` is the HTTP boundary for channel history and message creation.

`src/services/` contains the business logic. `src/services/messageService.ts` owns thread rules, notifications, read-state updates, and sync-event creation; `src/services/channelService.ts` owns channel creation and private-channel access rules.

`src/repositories/` contains data access. `src/repositories/messageRepository.ts` issues workspace-scoped message queries, `src/repositories/workspaceRepository.ts` establishes tenant membership, and `src/repositories/syncRepository.ts` persists the reconnect cursor stream.

`src/lib/` contains cross-cutting infrastructure. `src/lib/auth/session.ts` manages cookie-backed sessions, `src/lib/tenancy/workspaceContext.ts` resolves the authenticated user into a workspace-scoped membership, and `src/lib/realtime/socketServer.ts` authenticates websocket clients before joining workspace rooms.

`prisma/schema.prisma` defines the tenant-aware data model, including `Workspace`, `WorkspaceMembership`, `Channel`, `DirectConversation`, `Message`, `Notification`, `Attachment`, `SyncEvent`, and `AuditLog`. `prisma/seed.ts` creates a sample workspace and users so the flows have concrete data.

`tests/` holds the purposeful guardrail tests. Examples: `tests/services/channelService.permissions.test.ts` protects RBAC and `tests/repositories/messageRepository.isolation.test.ts` protects search scoping.
