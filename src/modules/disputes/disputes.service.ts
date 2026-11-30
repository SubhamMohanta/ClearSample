import type { Prisma } from "@/generated/prisma/client";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { type Page, paginationMeta, toSkipTake } from "@/lib/pagination";
import { getPrisma } from "@/lib/prisma";
import { AUDIT_ACTIONS, recordAudit } from "@/modules/audit/audit.repository";
import type { AuthUser } from "@/modules/auth/session";
import { findActiveLicenseId, revokeLicense } from "@/modules/licensing/licensing.repository";
import { requireParticipant } from "@/modules/licensing/licensing.service";
import {
  countDisputes,
  countOpenDisputesByUser,
  createDispute,
  type DisputeView,
  findDisputeById,
  findDisputes,
  findDisputeView,
  OPEN_DISPUTE_STATUSES,
  updateDisputeIfUnchanged,
} from "./disputes.repository";
import type {
  CreateDisputeInput,
  ListDisputesQuery,
  UpdateDisputeInput,
} from "./disputes.schemas";

/**
 * Disputes.
 *
 * Either participant of a licensing request can raise a dispute about it (for
 * example "this person does not own the recording"). An admin reviews it and
 * decides. The system never resolves a dispute or revokes a license on its
 * own: both are explicit admin actions recorded in the audit log.
 */

/** Raises a dispute. Only the producer or rights holder of the request may do so. */
export async function raiseDispute(
  actor: AuthUser,
  input: CreateDisputeInput,
): Promise<DisputeView> {
  // Throws 404 for outsiders and 403 for admins, who are not a party.
  await requireParticipant(actor, input.licensingRequestId);

  return getPrisma().$transaction(async (tx) => {
    const open = await countOpenDisputesByUser(tx, input.licensingRequestId, actor.id);
    if (open > 0) {
      throw new ConflictError("You already have an open dispute for this licensing request.");
    }

    const dispute = await createDispute(tx, {
      licensingRequestId: input.licensingRequestId,
      raisedById: actor.id,
      reason: input.reason,
    });
    await recordAudit(tx, {
      actorId: actor.id,
      action: AUDIT_ACTIONS.DISPUTE_RAISED,
      entityType: "Dispute",
      entityId: dispute.id,
      metadata: { licensingRequestId: input.licensingRequestId },
    });
    return dispute;
  });
}

/**
 * Lists disputes. An admin sees all of them. Everyone else sees the disputes
 * about licensing requests they take part in, including those raised by the
 * other party, so nobody is disputed behind their back.
 */
export async function listDisputes(
  actor: AuthUser,
  query: ListDisputesQuery,
): Promise<Page<DisputeView>> {
  const db = getPrisma();
  const where: Prisma.DisputeWhereInput = {};

  if (actor.role !== "ADMIN") {
    where.licensingRequest = {
      OR: [
        { producer: { userId: actor.id } },
        { sample: { rightsHolder: { userId: actor.id } } },
      ],
    };
  }
  if (query.status) where.status = query.status;

  const [items, total] = await Promise.all([
    findDisputes(db, { where, ...toSkipTake(query) }),
    countDisputes(db, where),
  ]);
  return { items, meta: paginationMeta(query, total) };
}

/**
 * Admin only (enforced by the route): start reviewing, resolve or dismiss a
 * dispute, optionally revoking the license when resolving.
 */
export async function updateDispute(
  admin: AuthUser,
  id: string,
  input: UpdateDisputeInput,
): Promise<DisputeView> {
  const db = getPrisma();
  const dispute = await findDisputeById(db, id);
  if (!dispute) throw new NotFoundError("Dispute not found.");

  if (!OPEN_DISPUTE_STATUSES.includes(dispute.status)) {
    throw new ConflictError("This dispute has already been closed.");
  }
  if (dispute.status === input.status) {
    throw new ConflictError(`This dispute is already ${input.status}.`);
  }

  const closing = input.status !== "UNDER_REVIEW";

  await db.$transaction(async (tx) => {
    const changed = await updateDisputeIfUnchanged(tx, {
      id,
      from: dispute.status,
      data: {
        status: input.status,
        resolutionNotes: input.resolutionNotes,
        ...(closing ? { resolvedById: admin.id, resolvedAt: new Date() } : {}),
      },
    });
    if (!changed) {
      throw new ConflictError("The dispute was changed by someone else. Reload it and try again.");
    }

    if (input.revokeLicense) {
      const license = await findActiveLicenseId(tx, dispute.licensingRequestId);
      if (!license) {
        throw new ConflictError("There is no active license to revoke for this request.");
      }
      await revokeLicense(tx, license.id);
      await recordAudit(tx, {
        actorId: admin.id,
        action: AUDIT_ACTIONS.LICENSE_REVOKED,
        entityType: "License",
        entityId: license.id,
        metadata: { disputeId: id, licensingRequestId: dispute.licensingRequestId },
      });
    }

    await recordAudit(tx, {
      actorId: admin.id,
      action: AUDIT_ACTIONS.DISPUTE_UPDATED,
      entityType: "Dispute",
      entityId: id,
      metadata: { from: dispute.status, to: input.status, licenseRevoked: input.revokeLicense },
    });
  });

  const updated = await findDisputeView(db, id);
  if (!updated) throw new NotFoundError("Dispute not found.");
  return updated;
}
