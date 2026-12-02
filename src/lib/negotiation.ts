import type { LicensingRequestStatus, VerificationStatus } from "@/generated/prisma/enums";
import { canTransition, isTerminalStatus } from "@/modules/licensing/state-machine";

/*
 * Which negotiation actions to offer a participant, and why the others are
 * unavailable.
 *
 * Everything is read from the backend's own transition table
 * (modules/licensing/state-machine.ts), so the buttons can never offer a move
 * the API would refuse. The server still checks every request; this only
 * shapes the screen.
 */

export type Party = "PRODUCER" | "RIGHTS_HOLDER";

export type NegotiationActionId = "startReview" | "makeOffer" | "approve" | "reject" | "cancel";

export type NegotiationAction = {
  id: NegotiationActionId;
  label: string;
  /** One line under the button explaining what it does, or why it can't be used now. */
  hint: string;
  allowed: boolean;
};

const STATUS_WORDS: Record<LicensingRequestStatus, string> = {
  PENDING: "pending",
  UNDER_REVIEW: "under review",
  OFFER_SENT: "waiting on an offer from the rights holder",
  COUNTER_OFFERED: "waiting on a counteroffer from the producer",
  APPROVED: "approved",
  REJECTED: "rejected",
  CANCELLED: "cancelled",
  EXPIRED: "expired",
};

/** The status a new offer from this party would move the request to. */
export function offerTarget(party: Party): LicensingRequestStatus {
  return party === "RIGHTS_HOLDER" ? "OFFER_SENT" : "COUNTER_OFFERED";
}

/**
 * The actions this party has on a request in `status`.
 *
 * Producers never get a general "Approve". The only approval open to them is
 * accepting an offer the rights holder wrote (OFFER_SENT -> APPROVED), so it
 * is labelled and explained as exactly that, and it never appears for terms
 * the producer proposed themselves.
 */
export function getNegotiationActions(
  status: LicensingRequestStatus,
  party: Party,
  rightsHolderVerification: VerificationStatus,
): NegotiationAction[] {
  if (isTerminalStatus(status)) return [];

  const can = (to: LicensingRequestStatus) => canTransition(status, to, party);
  const isVerified = rightsHolderVerification === "VERIFIED";
  const unverifiedHint =
    "Approval needs a verified rights holder. Verification is reviewed by an admin.";

  if (party === "RIGHTS_HOLDER") {
    const approveAllowed = can("APPROVED") && isVerified;
    return [
      {
        id: "startReview",
        label: "Start review",
        allowed: can("UNDER_REVIEW"),
        hint: can("UNDER_REVIEW")
          ? "Tell the producer you are looking at their request."
          : "Already under review.",
      },
      {
        id: "makeOffer",
        label: status === "COUNTER_OFFERED" ? "Send a new offer" : "Send an offer",
        allowed: can("OFFER_SENT"),
        hint: can("OFFER_SENT")
          ? "Propose your own price and terms."
          : status === "PENDING"
            ? "Start the review before making an offer."
            : "Your offer is with the producer. Wait for their reply.",
      },
      {
        id: "approve",
        label: status === "COUNTER_OFFERED" ? "Accept counteroffer" : "Approve at proposed price",
        allowed: approveAllowed,
        hint: !can("APPROVED")
          ? status === "PENDING"
            ? "Start the review before approving."
            : "You can't accept your own offer. The producer decides."
          : !isVerified
            ? unverifiedHint
            : status === "COUNTER_OFFERED"
              ? "Accept the producer's latest price and terms. This issues the license."
              : "Accept the producer's proposed price. This issues the license.",
      },
      {
        id: "reject",
        label: "Reject request",
        allowed: can("REJECTED"),
        hint: "Decline and close the request. No license is issued.",
      },
    ];
  }

  const acceptAllowed = can("APPROVED") && isVerified;
  return [
    {
      id: "makeOffer",
      label: "Send a counteroffer",
      allowed: can("COUNTER_OFFERED"),
      hint: can("COUNTER_OFFERED")
        ? "Answer the rights holder's offer with your own price and terms."
        : status === "COUNTER_OFFERED"
          ? "Your counteroffer is with the rights holder. Wait for their reply."
          : "You can counter once the rights holder has made an offer.",
    },
    {
      id: "approve",
      label: "Accept the rights holder's offer",
      allowed: acceptAllowed,
      hint: !can("APPROVED")
        ? status === "COUNTER_OFFERED"
          ? "You can't accept your own terms. The rights holder decides."
          : "There is no offer from the rights holder to accept yet."
        : !isVerified
          ? unverifiedHint
          : "Agree to the rights holder's price and terms. This issues the license.",
    },
    {
      id: "cancel",
      label: "Cancel request",
      allowed: can("CANCELLED"),
      hint: "Withdraw the request. No license is issued.",
    },
  ];
}

/** A plain-language line about whose turn it is, for the request header. */
export function describeTurn(status: LicensingRequestStatus, party: Party): string {
  if (isTerminalStatus(status)) return `This request is ${STATUS_WORDS[status]}. No further changes are possible.`;
  const theirMove =
    (party === "PRODUCER" && (status === "PENDING" || status === "UNDER_REVIEW" || status === "COUNTER_OFFERED")) ||
    (party === "RIGHTS_HOLDER" && status === "OFFER_SENT");
  if (theirMove) {
    return party === "PRODUCER"
      ? "Waiting for the rights holder. Silence never grants permission."
      : "Waiting for the producer to reply to your offer.";
  }
  return "Your move.";
}

/** Statuses where the given party is the one expected to act next. */
export function actionableStatuses(party: Party): LicensingRequestStatus[] {
  return party === "PRODUCER" ? ["OFFER_SENT"] : ["PENDING", "UNDER_REVIEW", "COUNTER_OFFERED"];
}

export const OPEN_REQUEST_STATUSES: LicensingRequestStatus[] = [
  "PENDING",
  "UNDER_REVIEW",
  "OFFER_SENT",
  "COUNTER_OFFERED",
];
