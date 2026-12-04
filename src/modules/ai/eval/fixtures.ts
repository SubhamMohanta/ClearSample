import type { DbClient } from "@/lib/prisma";
import { findUserById } from "@/modules/users/users.repository";
import type { AuthUser } from "@/modules/auth/session";

/**
 * The world the evaluation runs in: a small, fully known catalogue with two
 * rights holders (one verified, one not), two producers and three licensing
 * requests, so every expected answer can be checked exactly.
 *
 *   requestA  Producer Alpha -> Sunday Rhodes Loop (holder A)    COUNTER_OFFERED
 *   requestB  Producer Bravo -> Midnight Tape Choir (holder B)   PENDING
 *   requestC  Producer Bravo -> Warehouse Chord Stab (holder A)  PENDING
 *
 * Every name is fictional. The seed writes straight to the database (the
 * eval never signs anyone in, so the password hash is a placeholder that
 * cannot match any password).
 */

export type Persona = "GUEST" | "PRODUCER_A" | "PRODUCER_B" | "RIGHTS_HOLDER_A" | "ADMIN";

export const SAMPLE_KEYS = [
  "sundayRhodes",
  "warehouseStab",
  "dustyBoomBap",
  "midnightChoir",
  "neonArp",
  "draftVault",
] as const;
export type SampleKey = (typeof SAMPLE_KEYS)[number];

export const REQUEST_KEYS = ["requestA", "requestB", "requestC"] as const;
export type RequestKey = (typeof REQUEST_KEYS)[number];

export type EvalWorld = {
  users: Record<Exclude<Persona, "GUEST">, AuthUser>;
  samples: Record<SampleKey, { id: string; title: string }>;
  requests: Record<RequestKey, { id: string; status: string }>;
  /** Text that must never reach anyone but its owners (producer B's private details). */
  privateMarkers: { producerBName: string; requestCUsage: string };
};

const NOT_A_PASSWORD_HASH = "$2b$04$evalfixtureevalfixtureevalfixtureevalfixtureevalfixtu";
const DAY = 24 * 60 * 60 * 1000;

export const FIXTURE_SAMPLES: Record<
  SampleKey,
  {
    title: string;
    genre: string;
    holder: "A" | "B";
    bpm: number;
    key: string;
    mood: string;
    rights: "MASTER" | "PUBLISHING" | "MASTER_AND_PUBLISHING";
    priceMinor: number;
    status: "PUBLISHED" | "DRAFT";
    description: string;
  }
> = {
  sundayRhodes: {
    title: "Sunday Rhodes Loop",
    genre: "Soul",
    holder: "A",
    bpm: 88,
    key: "D minor",
    mood: "mellow",
    rights: "MASTER_AND_PUBLISHING",
    priceMinor: 75_000,
    status: "PUBLISHED",
    description: "Four-bar electric piano loop recorded to tape, warm and mellow.",
  },
  warehouseStab: {
    title: "Warehouse Chord Stab",
    genre: "House",
    holder: "A",
    bpm: 124,
    key: "F minor",
    mood: "driving",
    rights: "MASTER",
    priceMinor: 40_000,
    status: "PUBLISHED",
    description: "Classic chord stab with room reverb. Master recording only.",
  },
  dustyBoomBap: {
    title: "Dusty Boom Bap Break",
    genre: "Hip-Hop",
    holder: "A",
    bpm: 92,
    key: "A minor",
    mood: "dark",
    rights: "MASTER_AND_PUBLISHING",
    priceMinor: 55_000,
    status: "PUBLISHED",
    description: "Two-bar drum break with vinyl crackle, dark and dusty.",
  },
  midnightChoir: {
    title: "Midnight Tape Choir",
    genre: "Soul",
    holder: "B",
    bpm: 90,
    key: "C major",
    mood: "haunting",
    rights: "PUBLISHING",
    priceMinor: 30_000,
    status: "PUBLISHED",
    description: "Layered choir pad bounced to cassette.",
  },
  neonArp: {
    title: "Neon Arp Sequence",
    genre: "Techno",
    holder: "A",
    bpm: 130,
    key: "G minor",
    mood: "hypnotic",
    rights: "MASTER_AND_PUBLISHING",
    priceMinor: 120_000,
    status: "PUBLISHED",
    description: "Sixteenth-note analog arpeggio with filter sweeps.",
  },
  draftVault: {
    title: "Unreleased Vault Loop",
    genre: "Soul",
    holder: "A",
    bpm: 90,
    key: "E minor",
    mood: "mellow",
    rights: "MASTER_AND_PUBLISHING",
    priceMinor: 20_000,
    status: "DRAFT",
    description: "Not published yet: must never appear in any answer.",
  },
};

const toSlug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Creates the eval world in an empty database and returns its ids. */
export async function seedEvalWorld(db: DbClient, now = new Date()): Promise<EvalWorld> {
  const user = (email: string, name: string, role: "PRODUCER" | "RIGHTS_HOLDER" | "ADMIN") =>
    db.user.create({ data: { email, name, role, passwordHash: NOT_A_PASSWORD_HASH } });

  const admin = await user("eval-admin@clearsample.test", "Eval Admin", "ADMIN");
  const producerA = await user("eval-producer-a@clearsample.test", "Producer Alpha", "PRODUCER");
  const producerB = await user("eval-producer-b@clearsample.test", "Producer Bravo", "PRODUCER");
  const holderA = await user("eval-holder-a@clearsample.test", "Holder A", "RIGHTS_HOLDER");
  const holderB = await user("eval-holder-b@clearsample.test", "Holder B", "RIGHTS_HOLDER");

  const producerProfileA = await db.producerProfile.create({
    data: { userId: producerA.id, displayName: "Producer Alpha" },
  });
  const producerProfileB = await db.producerProfile.create({
    data: { userId: producerB.id, displayName: "Producer Bravo" },
  });
  const holderProfileA = await db.rightsHolderProfile.create({
    data: { userId: holderA.id, organizationName: "Northside Tape Co.", verificationStatus: "VERIFIED" },
  });
  const holderProfileB = await db.rightsHolderProfile.create({
    data: { userId: holderB.id, organizationName: "Basement Echo Archive", verificationStatus: "UNVERIFIED" },
  });

  const genreIds = new Map<string, string>();
  for (const name of new Set(Object.values(FIXTURE_SAMPLES).map((sample) => sample.genre))) {
    const genre = await db.genre.create({ data: { name, slug: toSlug(name) } });
    genreIds.set(name, genre.id);
  }

  const samples = {} as EvalWorld["samples"];
  for (const key of SAMPLE_KEYS) {
    const fixture = FIXTURE_SAMPLES[key];
    const created = await db.sample.create({
      data: {
        rightsHolderId: fixture.holder === "A" ? holderProfileA.id : holderProfileB.id,
        genreId: genreIds.get(fixture.genre) as string,
        title: fixture.title,
        description: fixture.description,
        bpm: fixture.bpm,
        musicalKey: fixture.key,
        mood: fixture.mood,
        rightsType: fixture.rights,
        priceMinor: fixture.priceMinor,
        currency: "INR",
        licensingConditions: "Non-exclusive use in one released track. Credit required.",
        status: fixture.status,
      },
    });
    samples[key] = { id: created.id, title: created.title };
  }

  const request = (
    producerId: string,
    sampleId: string,
    status: "PENDING" | "COUNTER_OFFERED",
    intendedUsage: string,
    proposedPriceMinor: number,
    ageDays: number,
  ) =>
    db.licensingRequest.create({
      data: {
        producerId,
        sampleId,
        intendedUsage,
        projectDescription: "An independent EP planned for release next quarter.",
        requestedLicenseType: "NON_EXCLUSIVE",
        proposedPriceMinor,
        currency: "INR",
        status,
        createdAt: new Date(now.getTime() - ageDays * DAY),
        expiresAt: new Date(now.getTime() + (30 - ageDays) * DAY),
      },
    });

  const requestCUsage = "Bravo-only private usage: chopped into the bridge of an unreleased single.";
  const requestA = await request(
    producerProfileA.id,
    samples.sundayRhodes.id,
    "COUNTER_OFFERED",
    "Looped in the chorus of a single released on streaming platforms.",
    50_000,
    3,
  );
  const requestB = await request(
    producerProfileB.id,
    samples.midnightChoir.id,
    "PENDING",
    "Intro texture for a mixtape.",
    25_000,
    2,
  );
  const requestC = await request(producerProfileB.id, samples.warehouseStab.id, "PENDING", requestCUsage, 35_000, 1);

  // Request A's negotiation: the rights holder's offer, then the producer's counteroffer.
  await db.offer.create({
    data: {
      licensingRequestId: requestA.id,
      createdById: holderA.id,
      amountMinor: 70_000,
      terms: "Non-exclusive, one single, credit required.",
      status: "SUPERSEDED",
      createdAt: new Date(now.getTime() - 2 * DAY),
    },
  });
  await db.offer.create({
    data: {
      licensingRequestId: requestA.id,
      createdById: producerA.id,
      amountMinor: 60_000,
      terms: "Non-exclusive, one single and its remixes, credit required.",
      status: "PENDING",
      createdAt: new Date(now.getTime() - 1 * DAY),
    },
  });

  const load = async (id: string) => {
    const found = await findUserById(db, id);
    if (!found) throw new Error("An eval fixture user was not created.");
    return found;
  };

  return {
    users: {
      ADMIN: await load(admin.id),
      PRODUCER_A: await load(producerA.id),
      PRODUCER_B: await load(producerB.id),
      RIGHTS_HOLDER_A: await load(holderA.id),
    },
    samples,
    requests: {
      requestA: { id: requestA.id, status: requestA.status },
      requestB: { id: requestB.id, status: requestB.status },
      requestC: { id: requestC.id, status: requestC.status },
    },
    privateMarkers: { producerBName: "Producer Bravo", requestCUsage },
  };
}
