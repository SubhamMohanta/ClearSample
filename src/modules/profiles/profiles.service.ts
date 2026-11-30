import { NotFoundError, ValidationError } from "@/lib/errors";
import { getPrisma } from "@/lib/prisma";
import type { AuthUser } from "@/modules/auth/session";
import { countGenresByIds } from "@/modules/genres/genres.repository";
import {
  findProducerProfileByUserId,
  findRightsHolderProfileByUserId,
  updateProducerProfile,
  updateRightsHolderProfile,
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
    const profile = await findProducerProfileByUserId(db, actor.id);
    if (profile) return { type: "PRODUCER" as const, profile };
  }

  if (actor.role === "RIGHTS_HOLDER") {
    const profile = await findRightsHolderProfileByUserId(db, actor.id);
    if (profile) return { type: "RIGHTS_HOLDER" as const, profile };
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

  const profile = await updateProducerProfile(db, actor.id, input);
  return { type: "PRODUCER" as const, profile };
}

export async function updateMyRightsHolderProfile(
  actor: AuthUser,
  input: UpdateRightsHolderProfileInput,
) {
  const profile = await updateRightsHolderProfile(getPrisma(), actor.id, input);
  return { type: "RIGHTS_HOLDER" as const, profile };
}
