import { describe, expect, it } from "vitest";
import { LicensingRequestStatus } from "@/generated/prisma/enums";
import {
  actionableStatuses,
  describeTurn,
  getNegotiationActions,
  type NegotiationActionId,
  offerTarget,
  type Party,
} from "@/lib/negotiation";
import { canTransition } from "@/modules/licensing/state-machine";

const allowed = (status: LicensingRequestStatus, party: Party, verification = "VERIFIED" as const) =>
  getNegotiationActions(status, party, verification)
    .filter((action) => action.allowed)
    .map((action) => action.id)
    .sort();

const STATUS_FOR: Record<Exclude<NegotiationActionId, "makeOffer">, LicensingRequestStatus> = {
  startReview: "UNDER_REVIEW",
  approve: "APPROVED",
  reject: "REJECTED",
  cancel: "CANCELLED",
};

describe("getNegotiationActions", () => {
  it("never enables anything the backend state machine would refuse", () => {
    for (const status of Object.values(LicensingRequestStatus)) {
      for (const party of ["PRODUCER", "RIGHTS_HOLDER"] as const) {
        for (const action of getNegotiationActions(status, party, "VERIFIED")) {
          if (!action.allowed) continue;
          const to = action.id === "makeOffer" ? offerTarget(party) : STATUS_FOR[action.id];
          expect(canTransition(status, to, party), `${party} ${action.id} from ${status}`).toBe(true);
        }
      }
    }
  });

  it("gives the rights holder the expected moves", () => {
    expect(allowed("PENDING", "RIGHTS_HOLDER")).toEqual(["reject", "startReview"]);
    expect(allowed("UNDER_REVIEW", "RIGHTS_HOLDER")).toEqual(["approve", "makeOffer", "reject"]);
    expect(allowed("OFFER_SENT", "RIGHTS_HOLDER")).toEqual(["reject"]);
    expect(allowed("COUNTER_OFFERED", "RIGHTS_HOLDER")).toEqual(["approve", "makeOffer", "reject"]);
  });

  it("gives the producer the expected moves", () => {
    expect(allowed("PENDING", "PRODUCER")).toEqual(["cancel"]);
    expect(allowed("UNDER_REVIEW", "PRODUCER")).toEqual(["cancel"]);
    expect(allowed("OFFER_SENT", "PRODUCER")).toEqual(["approve", "cancel", "makeOffer"]);
    expect(allowed("COUNTER_OFFERED", "PRODUCER")).toEqual(["cancel"]);
  });

  it("never gives a producer a general Approve, only accepting the rights holder's offer", () => {
    for (const status of Object.values(LicensingRequestStatus)) {
      for (const action of getNegotiationActions(status, "PRODUCER", "VERIFIED")) {
        expect(action.label).not.toMatch(/^approve/i);
        if (action.id === "approve" && action.allowed) expect(status).toBe("OFFER_SENT");
      }
    }
  });

  it("explains why the producer can't accept their own counteroffer", () => {
    const accept = getNegotiationActions("COUNTER_OFFERED", "PRODUCER", "VERIFIED").find((a) => a.id === "approve");
    expect(accept?.allowed).toBe(false);
    expect(accept?.hint).toMatch(/can't accept your own terms/);
  });

  it("disables approval while the rights holder is unverified, and says why", () => {
    for (const party of ["PRODUCER", "RIGHTS_HOLDER"] as const) {
      const status = party === "PRODUCER" ? "OFFER_SENT" : "UNDER_REVIEW";
      const approve = getNegotiationActions(status, party, "UNVERIFIED").find((a) => a.id === "approve");
      expect(approve?.allowed).toBe(false);
      expect(approve?.hint).toMatch(/verified rights holder/);
    }
  });

  it("offers nothing once a request is closed", () => {
    for (const status of ["APPROVED", "REJECTED", "CANCELLED", "EXPIRED"] as const) {
      expect(getNegotiationActions(status, "PRODUCER", "VERIFIED")).toEqual([]);
      expect(getNegotiationActions(status, "RIGHTS_HOLDER", "VERIFIED")).toEqual([]);
    }
  });
});

describe("turn helpers", () => {
  it("says whose move it is", () => {
    expect(describeTurn("OFFER_SENT", "PRODUCER")).toBe("Your move.");
    expect(describeTurn("OFFER_SENT", "RIGHTS_HOLDER")).toMatch(/Waiting for the producer/);
    expect(describeTurn("PENDING", "PRODUCER")).toMatch(/Silence never grants permission/);
    expect(describeTurn("EXPIRED", "PRODUCER")).toMatch(/expired/);
  });

  it("lists the statuses each party must act on", () => {
    expect(actionableStatuses("PRODUCER")).toEqual(["OFFER_SENT"]);
    expect(actionableStatuses("RIGHTS_HOLDER")).toEqual(["PENDING", "UNDER_REVIEW", "COUNTER_OFFERED"]);
  });
});
