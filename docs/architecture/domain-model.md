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
  WorkspaceMembership ||--o{ DirectConversationParticipant : participates
  WorkspaceMembership ||--o{ Attachment : uploads
  WorkspaceMembership ||--o{ ChannelReadState : tracks
  WorkspaceMembership ||--o{ DirectConversationReadState : tracks
  Channel ||--o{ ChannelReadState : has
  DirectConversation ||--o{ DirectConversationReadState : has
```

All relations above are declared in `prisma/schema.prisma`. Two are easy to misread:

- `ChannelMembership` and `DirectConversationParticipant` point at `WorkspaceMembership` through the **compound** key `(workspaceId, userId)` (schema lines 132 and 157), not through `WorkspaceMembership.id`. The database therefore refuses a channel membership or DM participant for a user who is not a member of that same workspace. This is a tenant guard enforced by a foreign key rather than by application code.
- `Message.parentMessageId` is a self-relation named `MessageThread` (lines 182-183) with `onDelete: SetNull`. The schema allows arbitrary depth; the one-level thread rule lives only in `messageService.postChannelMessage()` (lines 100-102).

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

## Keys and constraints that carry rules

| Constraint | Schema line | What it guarantees |
| --- | --- | --- |
| `User.email @unique` | 52 | One account per email; `authService.login()` lowercases before lookup; there is no signup path, so only the seed's lowercase literals exist |
| `Session.tokenHash @unique` | 63 | A token hash identifies at most one session |
| `WorkspaceMembership @@unique([workspaceId, userId])` | 104 | Powers `findUnique({ workspaceId_userId })` in `workspaceRepository.ts` lines 17-24, the tenant gate |
| `Channel @@unique([workspaceId, name])` | 121 | Channel names are unique per workspace. A duplicate create throws a Prisma unique-constraint error, which `handleRouteError()` does not map, so the client gets 500 |
| `ChannelMembership @@unique([channelId, userId])` | 135 | `addChannelMembers()` uses `skipDuplicates: true` (`channelRepository.ts` line 45) |
| `DirectConversationParticipant @@unique([conversationId, userId])` | 160 | No duplicate participants. There is no uniqueness on the *set* of participants, so two Alex-Riley DMs can exist; the seed avoids this with a `findFirst` pre-check (`prisma/seed.ts` lines 129-158) |
| `ChannelReadState @@unique([channelId, membershipId])` | 235 | One read pointer per member per channel; used as the upsert key |
| `SyncEvent.id Int @default(autoincrement())` | 254 | The reconnect cursor. Monotonic per database, not per workspace, so cursors from one workspace interleave with others; `listEventsAfter()` still filters by `workspaceId` |

Indexes worth noticing: `Message @@index([workspaceId, normalizedContent])` (line 190) is a B-tree index, and search uses Prisma `contains` (`messageRepository.ts` lines 123-125), which compiles to `LIKE '%...%'`. A leading wildcard cannot use a B-tree index, so search is a scan of the workspace's messages. That is acceptable at learning scale; a production version would use PostgreSQL full-text search or a trigram index.

## Fields and enums with no writer

These exist in the schema but no code path in `src/` writes them (grep-verified):

- `Message.kind` / `enum MessageKind { STANDARD SYSTEM }` (lines 31-34, 173) - always the default `STANDARD`.
- `Message.deletedAt` (line 176) - only read, in the search filter (`messageRepository.ts` line 122). Channel history and thread queries do not filter it.
- `SyncEventType.MESSAGE_DELETED` (line 44) - never appended.
- `Notification.isRead` (line 216) - only read (`notificationRepository.ts` line 46). There is no "mark notification read" endpoint, so unread notifications accumulate forever.
- `ChannelReadState` / `DirectConversationReadState` - the PATCH endpoints exist, but no client code calls them (`useMarkChannelRead()` in `src/hooks/useChannelMessages.ts` lines 38-49 is never imported).

## Which sync events are produced, and by whom

| Type | Producer | Payload |
| --- | --- | --- |
| `CHANNEL_CREATED` | `channelService.createChannel()` lines 72-84 | `channelId`, `name`, `visibility` |
| `MESSAGE_CREATED` | `messageService.postChannelMessage()` lines 189-201; `directMessageService.postMessage()` lines 92-103; seed (`prisma/seed.ts` lines 204-213, kickoff message only) | `messageId` plus `channelId`/`parentMessageId` or `directConversationId` |
| `READ_STATE_UPDATED` | `messageService.markChannelRead()` lines 270-281; `directMessageService.markConversationRead()` lines 144-155 | `channelId` or `conversationId`, `lastReadEventId`; `entityId` is the reader's membership ID |
| `PRESENCE_CHANGED` | `presenceService.setPresence()` lines 53-58 | full presence record |
| `TYPING_CHANGED` | `presenceService.setTyping()` lines 92-97 | full presence record including typing target |

Presence and typing are described as ephemeral in `presenceService.ts` (the in-memory `presenceStore` at line 18), but each change is also persisted as a `SyncEvent` row. The in-memory map is per process and is lost on restart; the rows are never pruned.

## Exercises

Goal: read the schema as a security document. **Check:** name the two models whose foreign key to `WorkspaceMembership` uses `(workspaceId, userId)` and explain what insert the database would reject.

Goal: find the thread-depth rule. **Check:** show that the schema permits replies to replies, and point to the single service line that forbids it.

Goal: make deletion real. **Check:** list every query that would need `deletedAt: null` added (start with `listChannelMessages`, `listThreadReplies`, `listDirectMessages` in `messageRepository.ts`) and which sync event type you would append.
