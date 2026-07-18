# Domain Model

```mermaid
erDiagram
  User ||--o{ Session : owns
  User ||--o{ WorkspaceMembership : joins
  Workspace ||--o{ WorkspaceMembership : has
  Workspace ||--o{ Channel : contains
  Workspace ||--o{ DirectConversation : contains
  Workspace ||--o{ Message : owns
  Workspace ||--o{ SyncEvent : emits
  WorkspaceMembership ||--o{ ChannelMembership : narrows_access
  Channel ||--o{ ChannelMembership : has
  Channel ||--o{ Message : contains
  DirectConversation ||--o{ DirectConversationParticipant : has
  DirectConversation ||--o{ Message : contains
  Message ||--o{ Message : thread_replies
  Message ||--o{ Attachment : has
  Message ||--o{ Notification : triggers
  WorkspaceMembership ||--o{ Notification : receives
  WorkspaceMembership ||--o{ AuditLog : acts
```

`User`
Schema/model: `prisma/schema.prisma` (`model User`)
Primary service owner: `src/services/authService.ts` via `login()`

`Session`
Schema/model: `prisma/schema.prisma` (`model Session`)
Primary service owner: `src/lib/auth/session.ts` via `createAppSession()` and `readAppSession()`

`Workspace`
Schema/model: `prisma/schema.prisma` (`model Workspace`)
Primary service owner: `src/services/workspaceService.ts` via `getWorkspaceShell()`

`WorkspaceMembership`
Schema/model: `prisma/schema.prisma` (`model WorkspaceMembership`)
Primary service owner: `src/lib/tenancy/workspaceContext.ts` via `requireWorkspaceContext()`

`Channel`
Schema/model: `prisma/schema.prisma` (`model Channel`)
Primary service owner: `src/services/channelService.ts` via `createChannel()` and `requireChannelAccess()`

`ChannelMembership`
Schema/model: `prisma/schema.prisma` (`model ChannelMembership`)
Primary service owner: `src/services/channelService.ts` because private-channel access depends on `requireChannelAccess()`

`DirectConversation`
Schema/model: `prisma/schema.prisma` (`model DirectConversation`)
Primary service owner: `src/services/directMessageService.ts` via `listMessages()` and `postMessage()`

`DirectConversationParticipant`
Schema/model: `prisma/schema.prisma` (`model DirectConversationParticipant`)
Primary service owner: `src/services/directMessageService.ts` because participant checks happen before DM reads and writes

`Message`
Schema/model: `prisma/schema.prisma` (`model Message`)
Primary service owner: `src/services/messageService.ts` for channels and `src/services/directMessageService.ts` for DMs

`Attachment`
Schema/model: `prisma/schema.prisma` (`model Attachment`)
Primary service owner: `src/services/attachmentService.ts` via `upload()`

`Notification`
Schema/model: `prisma/schema.prisma` (`model Notification`)
Primary service owner: `src/services/notificationService.ts` via `listUnread()`

`ChannelReadState` and `DirectConversationReadState`
Schema/model: `prisma/schema.prisma` (`model ChannelReadState`, `model DirectConversationReadState`)
Primary service owner: `src/services/messageService.ts` via `markChannelRead()` and `src/services/directMessageService.ts` via `markConversationRead()`

`SyncEvent`
Schema/model: `prisma/schema.prisma` (`model SyncEvent`)
Primary service owner: `src/services/syncService.ts` via `syncWorkspace()`

`AuditLog`
Schema/model: `prisma/schema.prisma` (`model AuditLog`)
Primary service owner: `src/services/channelService.ts` and `src/services/messageService.ts`
