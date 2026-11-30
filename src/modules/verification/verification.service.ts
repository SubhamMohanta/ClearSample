import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { type Page, paginationMeta, toSkipTake } from "@/lib/pagination";
import { getPrisma } from "@/lib/prisma";
import { AUDIT_ACTIONS, recordAudit } from "@/modules/audit/audit.repository";
import type { AuthUser } from "@/modules/auth/session";
import { findRightsHolderProfileByUserId } from "@/modules/profiles/profiles.repository";
import {
  countPendingVerifications,
  countVerifications,
  createVerification,
  findVerificationById,
  findVerificationForAdmin,
  findVerifications,
  findVerificationsByRightsHolder,
  reviewVerificationIfPending,
  setRightsHolderVerificationStatus,
} from "./verification.repository";
import type {
  ListVerificationsQuery,
  ReviewVerificationInput,
  SubmitVerificationInput,
} from "./verification.schemas";

/**
 * Rights-holder verification.
 *
 * A rights holder CLAIMS to control certain rights; an admin (a human)
 * reviews the evidence and decides. Nothing in this file verifies anyone
 * automatically, and the decision is always tied to the admin who made it.
 */

async function requireRightsHolderProfile(actor: AuthUser) {
  const profile = await findRightsHolderProfileByUserId(getPrisma(), actor.id);
  if (!profile) throw new ForbiddenError("Only rights holders can request verification.");
  return profile;
}

export async function submitVerification(actor: AuthUser, input: SubmitVerificationInput) {
  const profile = await requireRightsHolderProfile(actor);

  if (profile.verificationStatus === "VERIFIED") {
    throw new ConflictError("This rights holder is already verified.");
  }

  return getPrisma().$transaction(async (tx) => {
    if ((await countPendingVerifications(tx, profile.id)) > 0) {
      throw new ConflictError("A verification request is already waiting for review.");
    }

    const verification = await createVerification(tx, {
      rightsHolderId: profile.id,
      evidenceDescription: input.evidenceDescription,
    });
    await setRightsHolderVerificationStatus(tx, profile.id, "PENDING");
    await recordAudit(tx, {
      actorId: actor.id,
      action: AUDIT_ACTIONS.VERIFICATION_SUBMITTED,
      entityType: "RightsVerification",
      entityId: verification.id,
    });
    return verification;
  });
}

/** The caller's current verification status and all of their submissions. */
export async function getMyVerification(actor: AuthUser) {
  const profile = await requireRightsHolderProfile(actor);
  const submissions = await findVerificationsByRightsHolder(getPrisma(), profile.id);
  return { verificationStatus: profile.verificationStatus, submissions };
}

type AdminVerification = Awaited<ReturnType<typeof findVerifications>>[number];

/** Admin only (enforced by the route): the review queue. */
export async function listVerifications(
  query: ListVerificationsQuery,
): Promise<Page<AdminVerification>> {
  const db = getPrisma();
  const where = query.status ? { status: query.status } : {};

  const [items, total] = await Promise.all([
    findVerifications(db, { where, ...toSkipTake(query) }),
    countVerifications(db, where),
  ]);
  return { items, meta: paginationMeta(query, total) };
}

/**
 * Admin only (enforced by the route): approve or reject a submission.
 * The submission and the rights holder's profile are updated together in one
 * transaction, so they can never disagree with each other.
 */
export async function reviewVerification(
  admin: AuthUser,
  id: string,
  input: ReviewVerificationInput,
) {
  const db = getPrisma();
  const verification = await findVerificationById(db, id);
  if (!verification) throw new NotFoundError("Verification request not found.");

  await db.$transaction(async (tx) => {
    const reviewed = await reviewVerificationIfPending(tx, {
      id,
      status: input.decision,
      reviewedById: admin.id,
      reviewNotes: input.reviewNotes ?? null,
    });
    if (!reviewed) {
      throw new ConflictError("This verification request has already been reviewed.");
    }

    await setRightsHolderVerificationStatus(
      tx,
      verification.rightsHolderId,
      input.decision === "APPROVED" ? "VERIFIED" : "REJECTED",
    );
    await recordAudit(tx, {
      actorId: admin.id,
      action: AUDIT_ACTIONS.VERIFICATION_REVIEWED,
      entityType: "RightsVerification",
      entityId: id,
      metadata: { decision: input.decision, rightsHolderId: verification.rightsHolderId },
    });
  });

  return findVerificationForAdmin(db, id);
}
