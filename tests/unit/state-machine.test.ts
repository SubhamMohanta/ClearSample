import { describe, expect, it } from "vitest";
import type { LicensingRequestStatus } from "@/generated/prisma/enums";
import { ConflictError, ForbiddenError } from "@/lib/errors";
import {
  assertTransition,
  canTransition,
  isTerminalStatus,
  LICENSING_TRANSITIONS,
  type LicensingParty,
  OPEN_STATUSES,
} from "@/modules/licensing/state-machine";

const ALL_STATUSES = Object.keys(LICENSING_TRANSITIONS) as LicensingRequestStatus[];
const PARTIES: LicensingParty[] = ["PRODUCER", "RIGHTS_HOLDER", "SYSTEM"];

describe("licensing state machine", () => {
  it.each([
    ["PENDING", "UNDER_REVIEW", "RIGHTS_HOLDER"],
    ["UNDER_REVIEW", "OFFER_SENT", "RIGHTS_HOLDER"],
    ["UNDER_REVIEW", "APPROVED", "RIGHTS_HOLDER"],
    ["UNDER_REVIEW", "REJECTED", "RIGHTS_HOLDER"],
    ["OFFER_SENT", "COUNTER_OFFERED", "PRODUCER"],
    ["OFFER_SENT", "APPROVED", "PRODUCER"],
    ["COUNTER_OFFERED", "OFFER_SENT", "RIGHTS_HOLDER"],
    ["COUNTER_OFFERED", "APPROVED", "RIGHTS_HOLDER"],
    ["COUNTER_OFFERED", "REJECTED", "RIGHTS_HOLDER"],
    ["PENDING", "CANCELLED", "PRODUCER"],
    ["PENDING", "EXPIRED", "SYSTEM"],
  ] as const)("allows %s -> %s by %s", (from, to, party) => {
    expect(canTransition(from, to, party)).toBe(true);
    expect(() => assertTransition(from, to, party)).not.toThrow();
  });

  it.each([
    ["PENDING", "APPROVED", "RIGHTS_HOLDER"],
    ["PENDING", "OFFER_SENT", "RIGHTS_HOLDER"],
    ["PENDING", "COUNTER_OFFERED", "PRODUCER"],
    ["UNDER_REVIEW", "COUNTER_OFFERED", "PRODUCER"],
    ["OFFER_SENT", "OFFER_SENT", "RIGHTS_HOLDER"],
    ["COUNTER_OFFERED", "COUNTER_OFFERED", "PRODUCER"],
    ["UNDER_REVIEW", "PENDING", "RIGHTS_HOLDER"],
  ] as const)("has no transition %s -> %s", (from, to, party) => {
    expect(canTransition(from, to, party)).toBe(false);
    expect(() => assertTransition(from, to, party)).toThrow(ConflictError);
  });

  it.each([
    ["UNDER_REVIEW", "APPROVED", "PRODUCER"],
    ["COUNTER_OFFERED", "APPROVED", "PRODUCER"],
    ["OFFER_SENT", "APPROVED", "RIGHTS_HOLDER"],
    ["PENDING", "UNDER_REVIEW", "PRODUCER"],
    ["PENDING", "CANCELLED", "RIGHTS_HOLDER"],
    ["PENDING", "REJECTED", "PRODUCER"],
    ["PENDING", "EXPIRED", "PRODUCER"],
  ] as const)("forbids %s -> %s when asked by %s", (from, to, party) => {
    expect(canTransition(from, to, party)).toBe(false);
    expect(() => assertTransition(from, to, party)).toThrow(ForbiddenError);
  });

  it("never lets anyone leave a terminal state", () => {
    const terminal: LicensingRequestStatus[] = ["APPROVED", "REJECTED", "CANCELLED", "EXPIRED"];

    for (const from of terminal) {
      expect(isTerminalStatus(from)).toBe(true);
      for (const to of ALL_STATUSES) {
        for (const party of PARTIES) {
          expect(canTransition(from, to, party)).toBe(false);
        }
      }
    }
  });

  it("treats exactly the non-terminal states as open", () => {
    const nonTerminal = ALL_STATUSES.filter((status) => !isTerminalStatus(status));

    expect([...OPEN_STATUSES].sort()).toEqual(nonTerminal.sort());
  });

  it("lets every open state be cancelled, rejected and expired by the right party only", () => {
    for (const from of OPEN_STATUSES) {
      expect(LICENSING_TRANSITIONS[from].CANCELLED).toEqual(["PRODUCER"]);
      expect(LICENSING_TRANSITIONS[from].REJECTED).toEqual(["RIGHTS_HOLDER"]);
      expect(LICENSING_TRANSITIONS[from].EXPIRED).toEqual(["SYSTEM"]);
    }
  });

  it("only allows a producer to approve when the open offer came from the rights holder", () => {
    const statesWhereProducerCanApprove = ALL_STATUSES.filter((from) =>
      canTransition(from, "APPROVED", "PRODUCER"),
    );

    expect(statesWhereProducerCanApprove).toEqual(["OFFER_SENT"]);
  });

  it("never returns to PENDING", () => {
    for (const from of ALL_STATUSES) {
      expect(LICENSING_TRANSITIONS[from].PENDING).toBeUndefined();
    }
  });
});
