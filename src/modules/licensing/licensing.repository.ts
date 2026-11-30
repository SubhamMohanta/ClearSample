import type { Prisma } from "@/generated/prisma/client";
import type { LicensingRequestStatus, OfferStatus } from "@/generated/prisma/enums";
import type { DbClient } from "@/lib/prisma";

export const licenseSelect = {
  id: true,
  agreedPriceMinor: true,
  currency: true,
  licenseType: true,
  licenseTerms: true,
  status: true,
  documentReference: true,
  issuedAt: true,
} satisfies Prisma.LicenseSelect;

export const offerSelect = {
  id: true,
  amountMinor: true,
  terms: true,
  status: true,
  createdAt: true,
  respondedAt: true,
  createdBy: { select: { id: true, name: true, role: true } },
} satisfies Prisma.OfferSelect;

/** The shape of a licensing request returned to its participants. */
export const licensingRequestSelect = {
  id: true,
  intendedUsage: true,
  projectDescription: true,
  requestedLicenseType: true,
  proposedPriceMinor: true,
  currency: true,
  status: true,
  expiresAt: true,
  createdAt: true,
  updatedAt: true,
  producer: { select: { id: true, displayName: true } },
  sample: {
    select: {
      id: true,
      title: true,
      priceMinor: true,
      currency: true,
      rightsHolder: { select: { id: true, organizationName: true, verificationStatus: true } },
    },
  },
  license: { select: licenseSelect },
} satisfies Prisma.LicensingRequestSelect;

export type LicensingRequestView = Prisma.LicensingRequestGetPayload<{
  select: typeof licensingRequestSelect;
}>;

/**
 * Loads a request together with the facts services need to decide who may
 * act on it. This internal shape (it contains user ids) is never sent to a
 * client; responses use `licensingRequestSelect`.
 */
export function findRequestForAction(db: DbClient, id: string) {
  return db.licensingRequest.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      expiresAt: true,
      proposedPriceMinor: true,
      currency: true,
      requestedLicenseType: true,
      producerId: true,
      sampleId: true,
      producer: { select: { userId: true } },
      sample: {
        select: {
          licensingConditions: true,
          rightsHolderId: true,
          rightsHolder: { select: { userId: true, verificationStatus: true } },
        },
      },
    },
  });
}

export type RequestForAction = NonNullable<Awaited<ReturnType<typeof findRequestForAction>>>;

export function findRequestView(db: DbClient, id: string): Promise<LicensingRequestView | null> {
  return db.licensingRequest.findUnique({ where: { id }, select: licensingRequestSelect });
}

export function findRequests(
  db: DbClient,
  args: { where: Prisma.LicensingRequestWhereInput; skip: number; take: number },
): Promise<LicensingRequestView[]> {
  return db.licensingRequest.findMany({
    where: args.where,
    select: licensingRequestSelect,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    skip: args.skip,
    take: args.take,
  });
}

export function countRequests(
  db: DbClient,
  where: Prisma.LicensingRequestWhereInput,
): Promise<number> {
  return db.licensingRequest.count({ where });
}

export function createRequest(
  db: DbClient,
  data: Prisma.LicensingRequestUncheckedCreateInput,
): Promise<LicensingRequestView> {
  return db.licensingRequest.create({ data, select: licensingRequestSelect });
}

/**
 * Changes the status only if it is still the one we read earlier.
 *
 * Returns false when another request changed it in the meantime. This is
 * "optimistic concurrency control": instead of locking the row while we
 * think, we check at write time that nothing moved underneath us. Without it,
 * two people clicking at the same moment (one approving, one cancelling)
 * could both succeed.
 */
export async function updateRequestStatusIfUnchanged(
  db: DbClient,
  args: {
    id: string;
    from: LicensingRequestStatus;
    to: LicensingRequestStatus;
    expiresAt?: Date;
  },
): Promise<boolean> {
  const result = await db.licensingRequest.updateMany({
    where: { id: args.id, status: args.from },
    data: { status: args.to, expiresAt: args.expiresAt },
  });
  return result.count === 1;
}

export function findOverdueRequestIds(db: DbClient, now: Date, openStatuses: LicensingRequestStatus[]) {
  return db.licensingRequest.findMany({
    where: { status: { in: openStatuses }, expiresAt: { lte: now } },
    select: { id: true, status: true },
  });
}

export function findPendingOffer(db: DbClient, licensingRequestId: string) {
  return db.offer.findFirst({
    where: { licensingRequestId, status: "PENDING" },
    orderBy: { createdAt: "desc" },
    select: { id: true, amountMinor: true, terms: true, createdById: true },
  });
}

/** Closes every open offer of a request with the given outcome. */
export async function closePendingOffers(
  db: DbClient,
  licensingRequestId: string,
  status: Exclude<OfferStatus, "PENDING">,
): Promise<void> {
  await db.offer.updateMany({
    where: { licensingRequestId, status: "PENDING" },
    data: { status, respondedAt: new Date() },
  });
}

export function createOffer(db: DbClient, data: Prisma.OfferUncheckedCreateInput) {
  return db.offer.create({ data, select: offerSelect });
}

export function findOffers(db: DbClient, licensingRequestId: string) {
  return db.offer.findMany({
    where: { licensingRequestId },
    select: offerSelect,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

/** Everything the license document shows, loaded in one query. */
export function findLicenseForDocument(db: DbClient, licensingRequestId: string) {
  return db.license.findUnique({
    where: { licensingRequestId },
    select: {
      ...licenseSelect,
      licensingRequestId: true,
      licensingRequest: { select: { intendedUsage: true } },
      sample: { select: { id: true, title: true, rightsType: true } },
      producer: { select: { displayName: true } },
      rightsHolder: { select: { organizationName: true, verificationStatus: true } },
    },
  });
}

export function findActiveLicenseId(db: DbClient, licensingRequestId: string) {
  return db.license.findFirst({
    where: { licensingRequestId, status: "ACTIVE" },
    select: { id: true },
  });
}

export async function revokeLicense(db: DbClient, id: string): Promise<void> {
  await db.license.update({ where: { id }, data: { status: "REVOKED" } });
}

export function createLicense(db: DbClient, data: Prisma.LicenseUncheckedCreateInput) {
  return db.license.create({ data, select: licenseSelect });
}
