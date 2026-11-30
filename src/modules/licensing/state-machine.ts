import type { LicensingRequestStatus } from "@/generated/prisma/enums";
import { ConflictError, ForbiddenError } from "@/lib/errors";

/**
 * The licensing request state machine.
 *
 * A "state machine" is a fixed list of states plus a fixed list of allowed
 * moves between them. A request can only ever follow an arrow that is written
 * in the table below, and only when the right party asks for it. Anything not
 * listed is impossible, which is much safer than letting callers set any
 * status they like.
 *
 *   PENDING ──► UNDER_REVIEW ──► OFFER_SENT ◄──► COUNTER_OFFERED
 *                    │               │                 │
 *                    └───────────────┴────────┬────────┘
 *                                             ▼
 *                                         APPROVED
 *
 *   Any open state can also end as REJECTED (rights holder), CANCELLED
 *   (producer) or EXPIRED (system, when nobody acts in time).
 *
 * This file has no database or HTTP code on purpose: it is pure logic, so it
 * is easy to read, test and reason about.
 */

/** Who is asking for the change. SYSTEM is the automatic expiry job. */
export type LicensingParty = "PRODUCER" | "RIGHTS_HOLDER" | "SYSTEM";

type TransitionTable = Record<
  LicensingRequestStatus,
  Partial<Record<LicensingRequestStatus, readonly LicensingParty[]>>
>;

export const LICENSING_TRANSITIONS: TransitionTable = {
  PENDING: {
    UNDER_REVIEW: ["RIGHTS_HOLDER"],
    REJECTED: ["RIGHTS_HOLDER"],
    CANCELLED: ["PRODUCER"],
    EXPIRED: ["SYSTEM"],
  },
  UNDER_REVIEW: {
    // The rights holder accepts the producer's proposed price as it stands...
    APPROVED: ["RIGHTS_HOLDER"],
    // ...or answers with different terms.
    OFFER_SENT: ["RIGHTS_HOLDER"],
    REJECTED: ["RIGHTS_HOLDER"],
    CANCELLED: ["PRODUCER"],
    EXPIRED: ["SYSTEM"],
  },
  OFFER_SENT: {
    // The open offer was written by the rights holder, so the producer may
    // accept it. This is the only way a producer can cause an approval, and
    // it always rests on terms the rights holder put forward themselves.
    APPROVED: ["PRODUCER"],
    COUNTER_OFFERED: ["PRODUCER"],
    REJECTED: ["RIGHTS_HOLDER"],
    CANCELLED: ["PRODUCER"],
    EXPIRED: ["SYSTEM"],
  },
  COUNTER_OFFERED: {
    // The open offer was written by the producer, so only the rights holder
    // may accept it. A producer can never approve their own terms.
    APPROVED: ["RIGHTS_HOLDER"],
    OFFER_SENT: ["RIGHTS_HOLDER"],
    REJECTED: ["RIGHTS_HOLDER"],
    CANCELLED: ["PRODUCER"],
    EXPIRED: ["SYSTEM"],
  },
  // Terminal states: nothing can follow them.
  APPROVED: {},
  REJECTED: {},
  CANCELLED: {},
  EXPIRED: {},
};

/** States in which the request is still being worked on. */
export const OPEN_STATUSES: LicensingRequestStatus[] = [
  "PENDING",
  "UNDER_REVIEW",
  "OFFER_SENT",
  "COUNTER_OFFERED",
];

export function isTerminalStatus(status: LicensingRequestStatus): boolean {
  return Object.keys(LICENSING_TRANSITIONS[status]).length === 0;
}

export function canTransition(
  from: LicensingRequestStatus,
  to: LicensingRequestStatus,
  party: LicensingParty,
): boolean {
  return LICENSING_TRANSITIONS[from][to]?.includes(party) ?? false;
}

/**
 * Throws unless `party` may move a request from `from` to `to`.
 *   - 409 Conflict when the move does not exist at all from the current state.
 *   - 403 Forbidden when the move exists but belongs to the other party.
 */
export function assertTransition(
  from: LicensingRequestStatus,
  to: LicensingRequestStatus,
  party: LicensingParty,
): void {
  const allowedParties = LICENSING_TRANSITIONS[from][to];

  if (!allowedParties) {
    throw new ConflictError(`A licensing request that is ${from} cannot be changed to ${to}.`);
  }
  if (!allowedParties.includes(party)) {
    throw new ForbiddenError("You are not allowed to make this change to the licensing request.");
  }
}
