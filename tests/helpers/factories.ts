import type { Role, SampleStatus, VerificationStatus } from "@/generated/prisma/enums";
import { getPrisma } from "@/lib/prisma";
import { hashPassword } from "@/modules/auth/password";

/**
 * Factories create the records a test needs in one line, with sensible
 * defaults, so each test only spells out what matters to it.
 */

export const TEST_PASSWORD = "correct-horse-battery";

let counter = 0;
function unique(): number {
  counter += 1;
  return counter;
}

let cachedHash: Promise<string> | undefined;
function testPasswordHash(): Promise<string> {
  cachedHash ??= hashPassword(TEST_PASSWORD);
  return cachedHash;
}

async function createUser(role: Role, overrides: { email?: string; name?: string } = {}) {
  const n = unique();
  const name = overrides.name ?? `${role} ${n}`;
  return getPrisma().user.create({
    data: {
      name,
      email: overrides.email ?? `${role.toLowerCase()}${n}@example.test`,
      passwordHash: await testPasswordHash(),
      role,
    },
  });
}

export async function createProducer(overrides: { email?: string } = {}) {
  const user = await createUser("PRODUCER", overrides);
  const profile = await getPrisma().producerProfile.create({
    data: { userId: user.id, displayName: user.name },
  });
  return { ...user, profileId: profile.id };
}

export async function createRightsHolder(
  options: { verificationStatus?: VerificationStatus; email?: string } = {},
) {
  const user = await createUser("RIGHTS_HOLDER", options);
  const profile = await getPrisma().rightsHolderProfile.create({
    data: {
      userId: user.id,
      organizationName: `${user.name} Records`,
      verificationStatus: options.verificationStatus ?? "VERIFIED",
    },
  });
  return { ...user, profileId: profile.id };
}

export function createAdmin() {
  return createUser("ADMIN");
}

export function createGenre(name = `Genre ${unique()}`) {
  return getPrisma().genre.create({
    data: { name, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-") },
  });
}

export async function createSample(
  rightsHolderProfileId: string,
  overrides: {
    genreId?: string;
    title?: string;
    status?: SampleStatus;
    bpm?: number;
    priceMinor?: number;
    musicalKey?: string;
  } = {},
) {
  const genreId = overrides.genreId ?? (await createGenre()).id;
  return getPrisma().sample.create({
    data: {
      rightsHolderId: rightsHolderProfileId,
      genreId,
      title: overrides.title ?? `Sample ${unique()}`,
      description: "A warm analog loop.",
      bpm: overrides.bpm ?? 120,
      musicalKey: overrides.musicalKey ?? "A minor",
      rightsType: "MASTER_AND_PUBLISHING",
      priceMinor: overrides.priceMinor ?? 50_000,
      currency: "INR",
      licensingConditions: "Standard terms: credit the rights holder on release.",
      status: overrides.status ?? "PUBLISHED",
    },
  });
}

/** A valid body for POST /api/v1/samples. */
export function sampleInput(genreId: string, overrides: Record<string, unknown> = {}) {
  return {
    title: "Midnight Rhodes",
    description: "Electric piano loop recorded to tape.",
    genreId,
    bpm: 92,
    musicalKey: "D minor",
    mood: "mellow",
    rightsType: "MASTER_AND_PUBLISHING",
    priceMinor: 75_000,
    licensingConditions: "Non-exclusive use in one released track.",
    ...overrides,
  };
}

/** A valid body for POST /api/v1/licensing-requests. */
export function licensingRequestInput(sampleId: string, overrides: Record<string, unknown> = {}) {
  return {
    sampleId,
    intendedUsage: "Looped in the chorus of a single released on streaming platforms.",
    projectDescription: "An independent four-track EP planned for release next quarter.",
    requestedLicenseType: "NON_EXCLUSIVE",
    proposedPriceMinor: 40_000,
    ...overrides,
  };
}
