import { NotFoundError, ValidationError } from "@/lib/errors";
import { getPrisma } from "@/lib/prisma";
import type { AuthUser } from "@/modules/auth/session";
import { countGenresByIds } from "@/modules/genres/genres.repository";
import {
  ensureProducerProfile,
  ensureRightsHolderProfile,
  findProducerProfileByUserId,
  findRightsHolderProfileByUserId,
  saveProducerProfile,
  saveRightsHolderProfile,
} from "./profiles.repository";
import type {
  UpdateProducerProfileInput,
  UpdateRightsHolderProfileInput,
} from "./profiles.schemas";

const NO_PROFILE_MESSAGE = "This account does not have a marketplace profile.";

/** Returns the caller's own profile; which kind depends on their role. */
export async function getMyProfile(actor: AuthUser) {
  const db = getPrisma();

  if (actor.role === "PRODUCER") {
    // A producer or rights holder without a profile row gets one here, so
    // they are never locked out of their own profile page.
    const profile =
      (await findProducerProfileByUserId(db, actor.id)) ??
      (await ensureProducerProfile(db, actor.id, actor.name));
    return { type: "PRODUCER" as const, profile };
  }

  if (actor.role === "RIGHTS_HOLDER") {
    const profile =
      (await findRightsHolderProfileByUserId(db, actor.id)) ??
      (await ensureRightsHolderProfile(db, actor.id, actor.name));
    return { type: "RIGHTS_HOLDER" as const, profile };
  }

  // Admins have no marketplace profile.
  throw new NotFoundError(NO_PROFILE_MESSAGE);
}

export async function updateMyProducerProfile(
  actor: AuthUser,
  input: UpdateProducerProfileInput,
) {
  const db = getPrisma();

  if (input.preferredGenreIds) {
    const uniqueIds = [...new Set(input.preferredGenreIds)];
    const existing = await countGenresByIds(db, uniqueIds);
    if (existing !== uniqueIds.length) {
      throw new ValidationError("One or more of the selected genres do not exist.");
    }
    input = { ...input, preferredGenreIds: uniqueIds };
  }

  const profile = await saveProducerProfile(db, actor.id, actor.name, input);
  return { type: "PRODUCER" as const, profile };
}

export async function updateMyRightsHolderProfile(
  actor: AuthUser,
  input: UpdateRightsHolderProfileInput,
) {
  const profile = await saveRightsHolderProfile(getPrisma(), actor.id, actor.name, input);
  return { type: "RIGHTS_HOLDER" as const, profile };
}
