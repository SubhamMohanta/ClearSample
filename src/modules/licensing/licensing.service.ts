import type { Prisma } from "@/generated/prisma/client";
import type { LicensingRequestStatus } from "@/generated/prisma/enums";
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { type Page, paginationMeta, toSkipTake } from "@/lib/pagination";
import { getPrisma } from "@/lib/prisma";
import { AUDIT_ACTIONS, recordAudit } from "@/modules/audit/audit.repository";
import type { AuthUser } from "@/modules/auth/session";
import {
  findProducerProfileByUserId,
  findRightsHolderProfileByUserId,
} from "@/modules/profiles/profiles.repository";
import { findSampleWithOwner } from "@/modules/samples/samples.repository";
import {
  closePendingOffers,
  countRequests,
  createLicense,
  createOffer as insertOffer,
  createRequest,
  findLicenseForDocument,
  findOffers,
  findOverdueRequestIds,
  findPendingOffer,
  findRequestForAction,
  findRequests,
  findRequestView,
  type LicensingRequestView,
  type RequestForAction,
  updateRequestStatusIfUnchanged,
} from "./licensing.repository";
import type {
  ChangeStatusInput,
  CreateLicensingRequestInput,
  CreateOfferInput,
  ListLicensingRequestsQuery,
} from "./licensing.schemas";
import { assertTransition, type LicensingParty, OPEN_STATUSES } from "./state-machine";

/**
 * Licensing workflow.
 *
 * All rules about who may do what, and in which order, live in this file and
 * in state-machine.ts. Route handlers only pass data in and out.
 */

/** An unanswered request expires after this long. Silence is never consent. */
const REQUEST_LIFETIME_DAYS = 30;

/**
 * Shown with every request and license. ClearSample records a workflow
 * between two parties; it does not decide legal questions.
 */
export const LEGAL_NOTICE =
  "ClearSample records a licensing workflow between the listed parties. " +
  "It does not provide legal advice and does not independently confirm who owns the rights. " +
  "An approved request or issued license record is not, by itself, proof of ownership " +
  "or a legally sufficient agreement.";

const REQUEST_NOT_FOUND = "Licensing request not found.";
const CHANGED_MEANWHILE =
  "The licensing request was changed by someone else. Reload it and try again.";

function expiryFrom(now: Date): Date {
  return new Date(now.getTime() + REQUEST_LIFETIME_DAYS * 24 * 60 * 60 * 1000);
}

function withLegalNotice<T>(request: T): T & { legalNotice: string } {
  return { ...request, legalNotice: LEGAL_NOTICE };
}

/**
 * Marks open requests whose deadline has passed as EXPIRED.
 *
 * There is no background job yet, so this runs at the start of every
 * licensing operation ("lazy expiry"). The result is the same from a caller's
 * point of view: an overdue request is always seen as expired.
 */
export async function expireOverdueRequests(now = new Date()): Promise<number> {
  const db = getPrisma();
  const overdue = await findOverdueRequestIds(db, now, OPEN_STATUSES);

  let expired = 0;
  for (const request of overdue) {
    await db.$transaction(async (tx) => {
      const changed = await updateRequestStatusIfUnchanged(tx, {
        id: request.id,
        from: request.status,
        to: "EXPIRED",
      });
      if (!changed) return;

      await closePendingOffers(tx, request.id, "REJECTED");
      await recordAudit(tx, {
        actorId: null,
        action: AUDIT_ACTIONS.LICENSING_REQUEST_STATUS_CHANGED,
        entityType: "LicensingRequest",
        entityId: request.id,
        metadata: { from: request.status, to: "EXPIRED", by: "SYSTEM" },
      });
      expired += 1;
    });
  }
  return expired;
}

/** Which side of the request the user is on, or null if they are not part of it. */
function getParty(actor: AuthUser, request: RequestForAction): "PRODUCER" | "RIGHTS_HOLDER" | null {
  if (request.producer.userId === actor.id) return "PRODUCER";
  if (request.sample.rightsHolder.userId === actor.id) return "RIGHTS_HOLDER";
  return null;
}

/**
 * Loads a request for reading. Only the two participants and admins may see
 * it; everyone else gets 404 so they cannot tell that it exists.
 */
export async function requireReadableRequest(
  actor: AuthUser,
  id: string,
): Promise<RequestForAction> {
  const request = await findRequestForAction(getPrisma(), id);
  if (!request) throw new NotFoundError(REQUEST_NOT_FOUND);
  if (actor.role !== "ADMIN" && !getParty(actor, request)) {
    throw new NotFoundError(REQUEST_NOT_FOUND);
  }
  return request;
}

/** Loads a request for changing. Only the two participants may act on it. */
export async function requireParticipant(
  actor: AuthUser,
  id: string,
): Promise<{ request: RequestForAction; party: LicensingParty }> {
  const request = await requireReadableRequest(actor, id);
  const party = getParty(actor, request);
  if (!party) {
    // An admin can read every request but takes no part in the negotiation.
    throw new ForbiddenError("Only the producer and the rights holder can change this request.");
  }
  return { request, party };
}

export async function createLicensingRequest(
  actor: AuthUser,
  input: CreateLicensingRequestInput,
) {
  await expireOverdueRequests();
  const db = getPrisma();

  const producer = await findProducerProfileByUserId(db, actor.id);
  if (!producer) throw new ForbiddenError("Only producers can request a license.");

  // Drafts, archived and deleted samples cannot be requested, and are
  // reported as "not found" so their existence is not revealed.
  const sample = await findSampleWithOwner(db, input.sampleId);
  if (!sample || sample.status !== "PUBLISHED") throw new NotFoundError("Sample not found.");

  const now = new Date();

  const request = await db.$transaction(async (tx) => {
    const openRequests = await countRequests(tx, {
      producerId: producer.id,
      sampleId: sample.id,
      status: { in: OPEN_STATUSES },
    });
    if (openRequests > 0) {
      throw new ConflictError("You already have an open licensing request for this sample.");
    }

    const created = await createRequest(tx, {
      producerId: producer.id,
      sampleId: sample.id,
      intendedUsage: input.intendedUsage,
      projectDescription: input.projectDescription,
      requestedLicenseType: input.requestedLicenseType,
      proposedPriceMinor: input.proposedPriceMinor,
      // The request is priced in the sample's currency.
      currency: sample.currency,
      expiresAt: expiryFrom(now),
    });
    await recordAudit(tx, {
      actorId: actor.id,
      action: AUDIT_ACTIONS.LICENSING_REQUEST_CREATED,
      entityType: "LicensingRequest",
      entityId: created.id,
      metadata: { sampleId: sample.id, proposedPriceMinor: input.proposedPriceMinor },
    });
    return created;
  });

  return withLegalNotice(request);
}

/**
 * Lists the requests the caller is part of: a producer sees the ones they
 * sent, a rights holder the ones for their samples, an admin all of them.
 */
export async function listLicensingRequests(
  actor: AuthUser,
  query: ListLicensingRequestsQuery,
): Promise<Page<LicensingRequestView>> {
  await expireOverdueRequests();
  const db = getPrisma();
  const where: Prisma.LicensingRequestWhereInput = {};

  if (actor.role === "PRODUCER") {
    const producer = await findProducerProfileByUserId(db, actor.id);
    if (!producer) throw new ForbiddenError();
    where.producerId = producer.id;
  } else if (actor.role === "RIGHTS_HOLDER") {
    const rightsHolder = await findRightsHolderProfileByUserId(db, actor.id);
    if (!rightsHolder) throw new ForbiddenError();
    where.sample = { rightsHolderId: rightsHolder.id };
  }
  if (query.status) where.status = query.status;

  const [items, total] = await Promise.all([
    findRequests(db, { where, ...toSkipTake(query) }),
    countRequests(db, where),
  ]);
  return { items, meta: paginationMeta(query, total) };
}

export async function getLicensingRequest(actor: AuthUser, id: string) {
  await expireOverdueRequests();
  await requireReadableRequest(actor, id);

  const request = await findRequestView(getPrisma(), id);
  if (!request) throw new NotFoundError(REQUEST_NOT_FOUND);
  return withLegalNotice(request);
}

/**
 * Moves a request to a new status (start review, approve, reject, cancel).
 *
 * Steps:
 *   1. Find out which side the caller is on (or refuse).
 *   2. Ask the state machine whether this side may make this move.
 *   3. In ONE transaction: change the status, settle the open offer, create
 *      the license when approving, and write the audit log. If any step
 *      fails, nothing is saved.
 */
export async function changeLicensingRequestStatus(
  actor: AuthUser,
  id: string,
  input: ChangeStatusInput,
) {
  await expireOverdueRequests();
  const { request, party } = await requireParticipant(actor, id);

  const from = request.status;
  const to: LicensingRequestStatus = input.status;
  assertTransition(from, to, party);

  // A decision to license must come from a rights holder whose ownership
  // claim an admin has verified. This also covers a producer accepting an
  // offer: the offer is only as good as the party who made it.
  if (to === "APPROVED" && request.sample.rightsHolder.verificationStatus !== "VERIFIED") {
    throw new ForbiddenError(
      "This request cannot be approved because the rights holder is not verified.",
    );
  }

  await getPrisma().$transaction(async (tx) => {
    const changed = await updateRequestStatusIfUnchanged(tx, { id, from, to });
    if (!changed) throw new ConflictError(CHANGED_MEANWHILE);

    if (to === "APPROVED") {
      let agreedPriceMinor = request.proposedPriceMinor;
      let licenseTerms = request.sample.licensingConditions;
      let acceptedOfferId: string | null = null;

      // Approving after a negotiation means accepting the open offer.
      if (from !== "UNDER_REVIEW") {
        const offer = await findPendingOffer(tx, id);
        if (!offer) throw new ConflictError("There is no open offer to accept.");
        // Defence in depth: the state machine already prevents this.
        if (offer.createdById === actor.id) {
          throw new ForbiddenError("You cannot accept your own offer.");
        }
        agreedPriceMinor = offer.amountMinor;
        licenseTerms = offer.terms;
        acceptedOfferId = offer.id;
        await closePendingOffers(tx, id, "ACCEPTED");
      }

      // Copy the agreed price and terms into the license (a snapshot), so
      // later edits to the sample cannot rewrite what was agreed.
      const license = await createLicense(tx, {
        licensingRequestId: id,
        sampleId: request.sampleId,
        producerId: request.producerId,
        rightsHolderId: request.sample.rightsHolderId,
        agreedPriceMinor,
        currency: request.currency,
        licenseType: request.requestedLicenseType,
        licenseTerms,
      });
      await recordAudit(tx, {
        actorId: actor.id,
        action: AUDIT_ACTIONS.LICENSE_ISSUED,
        entityType: "License",
        entityId: license.id,
        metadata: { licensingRequestId: id, agreedPriceMinor, acceptedOfferId },
      });
    } else if (to === "REJECTED" || to === "CANCELLED") {
      await closePendingOffers(tx, id, "REJECTED");
    }

    await recordAudit(tx, {
      actorId: actor.id,
      action: AUDIT_ACTIONS.LICENSING_REQUEST_STATUS_CHANGED,
      entityType: "LicensingRequest",
      entityId: id,
      metadata: { from, to, by: party, ...(input.reason ? { reason: input.reason } : {}) },
    });
  });

  return getLicensingRequest(actor, id);
}

/**
 * Makes an offer (rights holder) or a counteroffer (producer).
 *
 * The caller does not choose the resulting status. It follows from who they
 * are: a rights holder's offer leads to OFFER_SENT, a producer's to
 * COUNTER_OFFERED, and the state machine decides whether that is allowed now.
 */
export async function createOffer(actor: AuthUser, input: CreateOfferInput) {
  await expireOverdueRequests();
  const { request, party } = await requireParticipant(actor, input.licensingRequestId);

  const from = request.status;
  const to: LicensingRequestStatus = party === "RIGHTS_HOLDER" ? "OFFER_SENT" : "COUNTER_OFFERED";
  assertTransition(from, to, party);

  return getPrisma().$transaction(async (tx) => {
    const changed = await updateRequestStatusIfUnchanged(tx, {
      id: request.id,
      from,
      to,
      // Each new offer gives the other side a fresh period to answer.
      expiresAt: expiryFrom(new Date()),
    });
    if (!changed) throw new ConflictError(CHANGED_MEANWHILE);

    // Only one offer is open at a time; the new one replaces the previous.
    await closePendingOffers(tx, request.id, "SUPERSEDED");

    const offer = await insertOffer(tx, {
      licensingRequestId: request.id,
      createdById: actor.id,
      amountMinor: input.amountMinor,
      terms: input.terms,
    });
    await recordAudit(tx, {
      actorId: actor.id,
      action: AUDIT_ACTIONS.OFFER_CREATED,
      entityType: "Offer",
      entityId: offer.id,
      metadata: { licensingRequestId: request.id, amountMinor: input.amountMinor, from, to },
    });
    return offer;
  });
}

/** Formats minor units as a readable amount: 36000 INR -> "INR 360.00". */
export function formatMoney(amountMinor: number, currency: string): string {
  const whole = Math.floor(amountMinor / 100);
  const fraction = String(amountMinor % 100).padStart(2, "0");
  return `${currency} ${whole}.${fraction}`;
}

/**
 * Produces the license document for an approved request, as plain text.
 *
 * The document is generated from the stored license record each time it is
 * requested, so nothing has to be kept in file storage, and it can never
 * disagree with the database. It states what the two parties agreed on the
 * platform; it is deliberately not presented as proof of ownership.
 */
export async function getLicenseDocument(
  actor: AuthUser,
  licensingRequestId: string,
): Promise<{ fileName: string; content: string }> {
  await requireReadableRequest(actor, licensingRequestId);

  const license = await findLicenseForDocument(getPrisma(), licensingRequestId);
  if (!license) {
    throw new NotFoundError("No license has been issued for this licensing request.");
  }

  const rightsHolder = license.rightsHolder;
  const lines = [
    "CLEARSAMPLE LICENSE RECORD",
    "==========================",
    "",
    `License ID:           ${license.id}`,
    `Licensing request ID: ${license.licensingRequestId}`,
    `Issued at (UTC):      ${license.issuedAt.toISOString()}`,
    `Status:               ${license.status}`,
    "",
    "PARTIES",
    "-------",
    `Licensor (rights holder): ${rightsHolder.organizationName}`,
    `  Verification status on ClearSample: ${rightsHolder.verificationStatus}`,
    `Licensee (producer):      ${license.producer.displayName}`,
    "",
    "LICENSED WORK",
    "-------------",
    `Sample:         ${license.sample.title}`,
    `Sample ID:      ${license.sample.id}`,
    `Rights claimed: ${license.sample.rightsType}`,
    "",
    "AGREED TERMS",
    "------------",
    `License type: ${license.licenseType}`,
    `Agreed price: ${formatMoney(license.agreedPriceMinor, license.currency)}`,
    `Intended use: ${license.licensingRequest.intendedUsage}`,
    "",
    "Terms:",
    license.licenseTerms,
    "",
    "IMPORTANT NOTICE",
    "----------------",
    LEGAL_NOTICE,
    "The 'rights claimed' above are the rights holder's own statement. Master and",
    "publishing rights can belong to different parties and may need to be cleared",
    "separately.",
    "",
  ];

  return { fileName: `clearsample-license-${license.id}.txt`, content: lines.join("\n") };
}

/** The negotiation history of a request, oldest first. */
export async function listOffers(actor: AuthUser, licensingRequestId: string) {
  await expireOverdueRequests();
  await requireReadableRequest(actor, licensingRequestId);
  return findOffers(getPrisma(), licensingRequestId);
}
