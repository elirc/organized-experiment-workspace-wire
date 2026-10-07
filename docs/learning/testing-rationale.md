# Testing Rationale

`tests/services/channelService.permissions.test.ts` verifies that `channelService.createChannel()` rejects a `GUEST` context with a `403`. This matters because role regressions often happen during otherwise-innocent product changes, and channel creation changes shared workspace structure for everyone. A fuller production suite would also hit `src/app/api/workspaces/[workspaceId]/channels/route.ts` end-to-end and verify the HTTP response body shape.

`tests/validation/messageSchemas.test.ts` exercises `createChannelMessageSchema` in `src/lib/validation/messageSchemas.ts` and proves whitespace-only messages fail before business logic runs. That is worth protecting because the message-create path is high-volume, and boundary validation is cheaper and safer than letting every downstream layer rediscover the same problem. A more complete suite would cover oversized payloads, invalid attachment IDs, and malformed thread IDs.

`tests/services/messageService.transition.test.ts` targets the nested-thread rejection in `messageService.postChannelMessage()` from `src/services/messageService.ts`. This is a great production guard because thread-depth rules are easy to weaken accidentally while refactoring, and the rest of the code assumes Slack-style single-root threads. A broader suite would also assert that valid root-thread replies increment `threadReplyCount` and create the correct notification side effects.

`tests/repositories/messageRepository.isolation.test.ts` inspects the query shape produced by `messageRepository.searchMessages()` in `src/repositories/messageRepository.ts`. The exact risk here is a cross-tenant or cross-conversation leak through search, which is one of the highest-blast-radius bugs in a messaging app. A more thorough suite would run against a real test database and prove that inaccessible rows are absent even when matching content exists in another workspace.

## What each test actually needs in order to run

All four files run under `vitest run` with `environment: "node"` and the `@` alias pointing at `src` (`vitest.config.ts`). No test talks to a database, but three of them import modules that construct one:

| Test | Imports that reach `src/lib/db.ts` | Needs env + `prisma generate`? |
| --- | --- | --- |
| `tests/validation/messageSchemas.test.ts` | none (only `zod`) | no |
| `tests/services/channelService.permissions.test.ts` | `channelService` -> `db` | yes |
| `tests/services/messageService.transition.test.ts` | `db`, `messageRepository`, `channelService`, `messageService` | yes |
| `tests/repositories/messageRepository.isolation.test.ts` | `messageRepository` -> `db` | yes |

`src/lib/db.ts` imports `src/lib/env.ts`, which calls `envSchema.parse()` at module load (line 16) and requires a URL-shaped `DATABASE_URL` and a `SESSION_SECRET` of at least 32 characters. `db.ts` then calls `new PrismaClient(...)` at module load (lines 16-24), which needs the generated client. So the minimum to run the suite is: install dependencies, `prisma generate`, and export both variables (the database does not have to be reachable). Without them, three files fail at import time, not at an assertion. There is no `.env.example` in the repo to remind you.

These tests were not run during this documentation pass: the repo has no `node_modules`, and installing was out of scope. The import chains above come from reading the files.

## How the mocks work (and what they do not prove)

- `channelService.permissions.test.ts` needs no mocks because `createChannel()` throws at the policy check (`channelService.ts` lines 35-37) before touching `db.$transaction`. It proves the GUEST branch only; it would still pass if MEMBER were accidentally blocked.
- `messageService.transition.test.ts` spies on `channelService.requireChannelAccess` and returns `{ id: "channel_1" }`, replaces `db.$transaction` with a function that calls the callback with `{}` as the transaction client, and spies on `messageRepository.findById` to return a parent that already has `parentMessageId`. The spies work because `messageService` calls these through the exported objects (`channelService.requireChannelAccess(...)`, `messageRepository.findById(...)`), so replacing the property is visible to the caller. The fake transaction client `{}` is never used because `findById` is mocked and the conflict is thrown before any other repository call. The test also implicitly proves that `incrementThreadReplyCount()` is not reached for a nested reply, since calling it on `{}` would throw a different error.
- `messageRepository.isolation.test.ts` passes a fake client with only `message.findMany` and asserts on the `where` object. It checks `workspaceId` and the exact `OR` array, but not `deletedAt: null`, not the `"__none__"` sentinel for empty lists, and not that `include` avoids sensitive columns. It would not catch the `passwordHash` exposure.
- `messageSchemas.test.ts` asserts the whitespace-only case throws a message matching `/required/i`, which is the custom message at `messageSchemas.ts` line 13 after `.trim()`.

## Extracted checks that were actually run

To check behavior without installing dependencies, the pure functions were copied (TypeScript types removed, logic unchanged) into a scratch `ww.test.mjs` file outside the repo and run with `node --test` on Node 22.16. Result: **9 tests, 9 passed, 0 failed.** Covered:

1. `canCreateChannel()` and `canPostMessage()` across all four roles (`policy.ts` lines 9-19).
2. `canAccessChannel()` for PUBLIC/PRIVATE with and without channel membership for all roles (lines 21-32).
3. `canModerateChannel()` (lines 34-42), including the MEMBER-with-MODERATOR-channel-role case.
4. `extractMentionMembershipIds()` and `MENTION_PATTERN` (`messageService.ts` lines 23-41): dedupe, rejects non-cuid and uppercase IDs, rejects IDs shorter than 25 characters.
5. Calling the extractor twice in a row returns the same result. A global regex used with `matchAll` does not leak `lastIndex` state between calls; this was asserted because a `g` regex at module scope is a common source of alternating-result bugs.
6. The private-channel notification filter (`messageService.ts` lines 147-184) modeled with plain arrays: owner and channel member kept; non-member MEMBER, GUEST, and an ID from another workspace dropped.
7. `sanitizeFileName()` (`attachmentService.ts` lines 16-18): `../../etc/passwd` becomes `.._.._etc_passwd`, backslashes and spaces become `_`, and a `..` name joined under the workspace folder with the UUID prefix cannot escape it.
8. `hashToken()` and `safeTokenMatch()` (`session.ts` lines 17-30): 64-char hex, deterministic, length-mismatch returns false without throwing.
9. A model of `listEventsAfter()` (`syncRepository.ts` lines 29-46) showing that other tenants' events are excluded while a private channel's `CHANNEL_CREATED` name is returned to any member of the same workspace.

Item 9 is a model of the Prisma `where` clause, not a database query; it demonstrates the logic of the filter, which is exactly two conditions.

## Gaps, ranked by what they would have caught

1. A response-shape test for any message endpoint that asserts the author object has no `passwordHash`. This is the highest-impact missing test because the leak is live today.
2. A sync test asserting that a GUEST's `/sync` page excludes private-channel events.
3. A route-level test for `handleRouteError()` covering `SyntaxError` and Prisma unique violations, which currently return 500.
4. A positive-path test for `postChannelMessage()` with a valid thread root that asserts `incrementThreadReplyCount()` was called once and a `THREAD_REPLY` notification was created for the root author but not for the replier.
5. A `listAccessibleChannels()` query-shape test for each role, mirroring the role matrix, so that the OWNER/ADMIN branch (lines 61-63) and `canAccessChannel()` cannot drift apart.
6. A `createChannel()` test proving that `initialMemberIds` from outside the workspace are dropped (`channelService.ts` lines 40-43).
7. A socket test proving that `workspace:subscribe` for a workspace the user does not belong to results in `workspace:disconnected` and no room join.

## Exercises

Goal: make the suite runnable. **Check:** you can state the three prerequisites (dependencies installed, `prisma generate`, both env vars set) and explain why `messageSchemas.test.ts` is the only file that passes without them.

Goal: strengthen the RBAC test. **Check:** add cases so the test fails if MEMBER loses channel-creation rights, not only if GUEST gains them.

Goal: write gap 1. **Check:** using the same fake-client technique as the isolation test, assert that `messageRepository.listChannelMessages()` passes an `include` whose `user` entry is a `select` without `passwordHash`. It should fail against the current code, then pass after the fix.
