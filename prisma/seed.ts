/**
 * Seed data for LOCAL DEVELOPMENT ONLY.
 *
 * Creates a few accounts and samples so the API has something to show.
 * Run with: npm run db:seed
 *
 * It is safe to run more than once: existing records are left alone.
 * It refuses to run in production, because it creates accounts with a
 * publicly known password.
 */
try {
  process.loadEnvFile();
} catch {
  // No .env file; the variables may already be set.
}

import { getPrisma } from "@/lib/prisma";
import { hashPassword } from "@/modules/auth/password";

const DEV_PASSWORD = "clearsample-dev-password";

const GENRES = [
  "Ambient",
  "Drum and Bass",
  "Funk",
  "Hip-Hop",
  "House",
  "Jazz",
  "Lo-Fi",
  "R&B",
  "Soul",
  "Techno",
];

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to seed: this script must never run in production.");
  }

  const db = getPrisma();
  const passwordHash = await hashPassword(DEV_PASSWORD);

  for (const name of GENRES) {
    await db.genre.upsert({
      where: { slug: slugify(name) },
      update: {},
      create: { name, slug: slugify(name) },
    });
  }

  await db.user.upsert({
    where: { email: "admin@clearsample.test" },
    update: {},
    create: { name: "Dev Admin", email: "admin@clearsample.test", passwordHash, role: "ADMIN" },
  });

  await db.user.upsert({
    where: { email: "producer@clearsample.test" },
    update: {},
    create: {
      name: "Dev Producer",
      email: "producer@clearsample.test",
      passwordHash,
      role: "PRODUCER",
      producerProfile: { create: { displayName: "Dev Producer" } },
    },
  });

  const verifiedHolder = await db.user.upsert({
    where: { email: "label@clearsample.test" },
    update: {},
    create: {
      name: "Dev Label",
      email: "label@clearsample.test",
      passwordHash,
      role: "RIGHTS_HOLDER",
      rightsHolderProfile: {
        // Marked verified directly so that the seeded samples can be published.
        // Real rights holders are only ever verified by an admin decision.
        create: { organizationName: "Dev Label Records", verificationStatus: "VERIFIED" },
      },
    },
    select: { rightsHolderProfile: { select: { id: true } } },
  });

  await db.user.upsert({
    where: { email: "newlabel@clearsample.test" },
    update: {},
    create: {
      name: "Unverified Label",
      email: "newlabel@clearsample.test",
      passwordHash,
      role: "RIGHTS_HOLDER",
      rightsHolderProfile: { create: { organizationName: "Unverified Label" } },
    },
  });

  const rightsHolderId = verifiedHolder.rightsHolderProfile?.id;
  if (rightsHolderId && (await db.sample.count({ where: { rightsHolderId } })) === 0) {
    const genreId = async (slug: string) =>
      (await db.genre.findUniqueOrThrow({ where: { slug } })).id;

    await db.sample.createMany({
      data: [
        {
          rightsHolderId,
          genreId: await genreId("soul"),
          title: "Sunday Rhodes Loop",
          description: "Four-bar electric piano loop, recorded to tape.",
          bpm: 88,
          musicalKey: "D minor",
          mood: "mellow",
          rightsType: "MASTER_AND_PUBLISHING",
          priceMinor: 75_000,
          licensingConditions: "Non-exclusive use in one released track. Credit required.",
          status: "PUBLISHED",
        },
        {
          rightsHolderId,
          genreId: await genreId("house"),
          title: "Warehouse Stab",
          description: "Classic chord stab with room reverb.",
          bpm: 124,
          musicalKey: "F minor",
          mood: "driving",
          rightsType: "MASTER",
          priceMinor: 40_000,
          licensingConditions: "Master use only. Publishing must be cleared separately.",
          status: "PUBLISHED",
        },
        {
          rightsHolderId,
          genreId: await genreId("jazz"),
          title: "Brushed Snare Break (draft)",
          description: "Two-bar drum break, brushes.",
          bpm: 96,
          rightsType: "MASTER_AND_PUBLISHING",
          priceMinor: 55_000,
          licensingConditions: "To be decided.",
          status: "DRAFT",
        },
      ],
    });
  }

  await db.$disconnect();

  console.log("Seed complete. Development accounts (password for all of them):");
  console.log(`  ${DEV_PASSWORD}`);
  console.log("  admin@clearsample.test      ADMIN");
  console.log("  producer@clearsample.test   PRODUCER");
  console.log("  label@clearsample.test      RIGHTS_HOLDER (verified)");
  console.log("  newlabel@clearsample.test   RIGHTS_HOLDER (unverified)");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
