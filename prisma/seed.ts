/**
 * What this file does: Seeds a realistic sample workspace so the messaging, search, notification, and permission flows have concrete data to study.
 * What calls it: Prisma's seed command configured in `package.json`.
 * What it calls: `src/lib/db.ts` and `src/lib/auth/password.ts`.
 * One thing a junior engineer would likely get wrong when writing something similar: Seeding unrelated data without preserving the same ownership and role boundaries the app depends on in production.
 */
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";

async function main() {
  const passwordHash = await hashPassword("Password123!");

  const [owner, admin, member, guest] = await Promise.all([
    db.user.upsert({
      where: { email: "alex@example.com" },
      update: {},
      create: { email: "alex@example.com", displayName: "Alex Owner", passwordHash }
    }),
    db.user.upsert({
      where: { email: "sam@example.com" },
      update: {},
      create: { email: "sam@example.com", displayName: "Sam Admin", passwordHash }
    }),
    db.user.upsert({
      where: { email: "riley@example.com" },
      update: {},
      create: { email: "riley@example.com", displayName: "Riley Member", passwordHash }
    }),
    db.user.upsert({
      where: { email: "taylor@example.com" },
      update: {},
      create: { email: "taylor@example.com", displayName: "Taylor Guest", passwordHash }
    })
  ]);

  const workspace = await db.workspace.upsert({
    where: { slug: "acme-design" },
    update: {},
    create: {
      name: "Acme Design",
      slug: "acme-design"
    }
  });

  await Promise.all([
    db.workspaceMembership.upsert({
      where: { workspaceId_userId: { workspaceId: workspace.id, userId: owner.id } },
      update: { role: "OWNER" },
      create: { workspaceId: workspace.id, userId: owner.id, role: "OWNER" }
    }),
    db.workspaceMembership.upsert({
      where: { workspaceId_userId: { workspaceId: workspace.id, userId: admin.id } },
      update: { role: "ADMIN" },
      create: { workspaceId: workspace.id, userId: admin.id, role: "ADMIN" }
    }),
    db.workspaceMembership.upsert({
      where: { workspaceId_userId: { workspaceId: workspace.id, userId: member.id } },
      update: { role: "MEMBER" },
      create: { workspaceId: workspace.id, userId: member.id, role: "MEMBER" }
    }),
    db.workspaceMembership.upsert({
      where: { workspaceId_userId: { workspaceId: workspace.id, userId: guest.id } },
      update: { role: "GUEST" },
      create: { workspaceId: workspace.id, userId: guest.id, role: "GUEST" }
    })
  ]);

  const memberships = await db.workspaceMembership.findMany({
    where: { workspaceId: workspace.id }
  });

  const ownerMembership = memberships.find((entry) => entry.userId === owner.id)!;
  const adminMembership = memberships.find((entry) => entry.userId === admin.id)!;
  const memberMembership = memberships.find((entry) => entry.userId === member.id)!;

  const [announcements, engineering] = await Promise.all([
    db.channel.upsert({
      where: {
        workspaceId_name: {
          workspaceId: workspace.id,
          name: "announcements"
        }
      },
      update: {},
      create: {
        workspaceId: workspace.id,
        createdById: ownerMembership.id,
        name: "announcements",
        description: "Leadership updates and shipping notes",
        visibility: "PUBLIC"
      }
    }),
    db.channel.upsert({
      where: {
        workspaceId_name: {
          workspaceId: workspace.id,
          name: "engineering"
        }
      },
      update: {},
      create: {
        workspaceId: workspace.id,
        createdById: adminMembership.id,
        name: "engineering",
        description: "Private product and architecture coordination",
        visibility: "PRIVATE"
      }
    })
  ]);

  await Promise.all([
    db.channelMembership.upsert({
      where: { channelId_userId: { channelId: engineering.id, userId: owner.id } },
      update: { role: "MODERATOR" },
      create: { workspaceId: workspace.id, channelId: engineering.id, userId: owner.id, role: "MODERATOR" }
    }),
    db.channelMembership.upsert({
      where: { channelId_userId: { channelId: engineering.id, userId: admin.id } },
      update: { role: "MODERATOR" },
      create: { workspaceId: workspace.id, channelId: engineering.id, userId: admin.id, role: "MODERATOR" }
    }),
    db.channelMembership.upsert({
      where: { channelId_userId: { channelId: engineering.id, userId: member.id } },
      update: { role: "MEMBER" },
      create: { workspaceId: workspace.id, channelId: engineering.id, userId: member.id, role: "MEMBER" }
    })
  ]);

  const existingConversation = await db.directConversation.findFirst({
    where: {
      workspaceId: workspace.id,
      AND: [
        {
          participants: {
            some: {
              userId: owner.id
            }
          }
        },
        {
          participants: {
            some: {
              userId: member.id
            }
          }
        },
        {
          participants: {
            every: {
              userId: {
                in: [owner.id, member.id]
              }
            }
          }
        }
      ]
    }
  });

  const conversation =
    existingConversation ??
    (await db.directConversation.create({
      data: {
        workspaceId: workspace.id,
        participants: {
          create: [
            { workspaceId: workspace.id, userId: owner.id },
            { workspaceId: workspace.id, userId: member.id }
          ]
        }
      }
    }));

  const kickoff = await db.message.create({
    data: {
      workspaceId: workspace.id,
      authorMembershipId: ownerMembership.id,
      channelId: announcements.id,
      content: "Kickoff is live. Riley, see the architecture notes in engineering.",
      normalizedContent: "kickoff is live. riley, see the architecture notes in engineering."
    }
  });

  await db.message.create({
    data: {
      workspaceId: workspace.id,
      authorMembershipId: adminMembership.id,
      channelId: engineering.id,
      content: `Thread starter for websocket reconnect work. @[${memberMembership.id}] please review sync cursor handling.`,
      normalizedContent: `thread starter for websocket reconnect work. @[${memberMembership.id}] please review sync cursor handling.`
    }
  });

  await db.message.create({
    data: {
      workspaceId: workspace.id,
      authorMembershipId: memberMembership.id,
      directConversationId: conversation.id,
      content: "I traced the request lifecycle docs and I am ready to pair on the inbox flow.",
      normalizedContent: "i traced the request lifecycle docs and i am ready to pair on the inbox flow."
    }
  });

  await db.syncEvent.createMany({
    data: [
      {
        workspaceId: workspace.id,
        type: "MESSAGE_CREATED",
        entityId: kickoff.id,
        payload: { channelId: announcements.id, messageId: kickoff.id }
      }
    ]
  });
}

main()
  .then(async () => {
    await db.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await db.$disconnect();
    process.exit(1);
  });
