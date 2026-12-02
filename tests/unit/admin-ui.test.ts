import { describe, expect, it } from "vitest";
import {
  accountStatusControl,
  AUDIT_ACTION_LABELS,
  auditActionLabel,
  buildFilterHref,
  formatMetadata,
  parseAuditParams,
  parsePage,
  parseQueueTab,
  parseUserParams,
  queueTabToStatus,
  reviewNotesSchema,
  safeExternalUrl,
  statusReasonSchema,
} from "@/components/features/admin/admin-schemas";
import { reviewVerificationSchema } from "@/modules/verification/verification.schemas";
import { listAuditLogsQuerySchema, listUsersQuerySchema, updateUserStatusSchema } from "@/modules/admin/admin.schemas";
import { AUDIT_ACTIONS as BACKEND_AUDIT_ACTIONS } from "@/modules/audit/audit.repository";

const ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";

describe("review notes", () => {
  it("are required for every decision, approvals included", () => {
    expect(reviewNotesSchema.safeParse({ reviewNotes: "" }).success).toBe(false);
    expect(reviewNotesSchema.safeParse({ reviewNotes: "   " }).success).toBe(false);
    expect(reviewNotesSchema.safeParse({ reviewNotes: "x".repeat(2001) }).success).toBe(false);
  });

  it("produce a body the backend accepts for both decisions", () => {
    const { reviewNotes } = reviewNotesSchema.parse({ reviewNotes: "  Label contract checked.  " });
    expect(reviewNotes).toBe("Label contract checked.");
    for (const decision of ["APPROVED", "REJECTED"] as const) {
      expect(reviewVerificationSchema.safeParse({ decision, reviewNotes }).success).toBe(true);
    }
  });
});

describe("account status control", () => {
  it("offers Suspend for active accounts and Reactivate for suspended ones", () => {
    expect(accountStatusControl({ id: OTHER_ID, accountStatus: "ACTIVE" }, ADMIN_ID)).toMatchObject({
      allowed: true,
      next: "SUSPENDED",
      label: "Suspend",
    });
    expect(accountStatusControl({ id: OTHER_ID, accountStatus: "SUSPENDED" }, ADMIN_ID)).toMatchObject({
      allowed: true,
      next: "ACTIVE",
      label: "Reactivate",
    });
  });

  it("is disabled, with a reason, on the admin's own account", () => {
    const control = accountStatusControl({ id: ADMIN_ID, accountStatus: "ACTIVE" }, ADMIN_ID);
    expect(control.allowed).toBe(false);
    expect(control.reason).toMatch(/your account/i);
  });

  it("sends bodies the backend accepts", () => {
    expect(updateUserStatusSchema.safeParse({ accountStatus: "SUSPENDED" }).success).toBe(true);
    expect(updateUserStatusSchema.safeParse({ accountStatus: "ACTIVE", reason: "Appeal accepted" }).success).toBe(true);
    expect(statusReasonSchema.safeParse("x".repeat(1001)).success).toBe(false);
  });
});

describe("evidence links", () => {
  it("allows only absolute http(s) URLs", () => {
    expect(safeExternalUrl("https://example.com/contract.pdf")).toBe("https://example.com/contract.pdf");
    expect(safeExternalUrl("http://example.com")).toBe("http://example.com/");
  });

  it("refuses script, data and relative references", () => {
    expect(safeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(safeExternalUrl("JavaScript:alert(1)")).toBeNull();
    expect(safeExternalUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(safeExternalUrl("/files/evidence.pdf")).toBeNull();
    expect(safeExternalUrl("storage://bucket/key")).toBeNull();
    expect(safeExternalUrl(null)).toBeNull();
    expect(safeExternalUrl("")).toBeNull();
  });
});

describe("URL filters", () => {
  it("opens the verification queue on Pending and maps Verified to APPROVED", () => {
    expect(parseQueueTab(null)).toBe("PENDING");
    expect(parseQueueTab("nonsense")).toBe("PENDING");
    expect(queueTabToStatus(parseQueueTab("APPROVED"))).toBe("APPROVED");
    expect(queueTabToStatus(parseQueueTab("ALL"))).toBeUndefined();
  });

  it("reads pages defensively", () => {
    expect(parsePage(null)).toBe(1);
    expect(parsePage("0")).toBe(1);
    expect(parsePage("-3")).toBe(1);
    expect(parsePage("2.5")).toBe(1);
    expect(parsePage("4")).toBe(4);
  });

  it("keeps only user filters the backend accepts", () => {
    const params = parseUserParams(new URLSearchParams("q=%20label%20&role=ADMIN&status=GONE&page=2"));
    expect(params).toEqual({ q: "label", role: "ADMIN", status: undefined, page: 2 });
    expect(
      listUsersQuerySchema.safeParse({ q: params.q, role: params.role, page: params.page, pageSize: 20 }).success,
    ).toBe(true);
  });

  it("drops audit filters the backend would reject", () => {
    const bad = parseAuditParams(new URLSearchParams(`actorId=not-a-uuid&action=DROP_TABLE&entityType=Nope&entityId=${"x".repeat(65)}`));
    expect(bad).toEqual({ action: undefined, entityType: undefined, entityId: undefined, actorId: undefined, page: 1 });

    const good = parseAuditParams(
      new URLSearchParams(`actorId=${OTHER_ID}&action=USER_STATUS_CHANGED&entityType=User&entityId=abc&page=3`),
    );
    expect(good).toEqual({ action: "USER_STATUS_CHANGED", entityType: "User", entityId: "abc", actorId: OTHER_ID, page: 3 });
    expect(listAuditLogsQuerySchema.safeParse({ ...good, pageSize: 25 }).success).toBe(true);
  });

  it("builds short URLs without empty values or page 1", () => {
    expect(buildFilterHref("/admin/users", { q: "", role: undefined, page: 1 })).toBe("/admin/users");
    expect(buildFilterHref("/admin/users", { q: "a b", role: "ADMIN", page: 2 })).toBe("/admin/users?q=a+b&role=ADMIN&page=2");
  });
});

describe("audit display", () => {
  it("has a label for every action the backend records", () => {
    expect(Object.keys(AUDIT_ACTION_LABELS).sort()).toEqual(Object.keys(BACKEND_AUDIT_ACTIONS).sort());
    expect(auditActionLabel("SOMETHING_NEW")).toBe("SOMETHING_NEW");
  });

  it("formats metadata as JSON and hides empty metadata", () => {
    expect(formatMetadata(null)).toBeNull();
    expect(formatMetadata({})).toBeNull();
    expect(formatMetadata({ from: "ACTIVE", to: "SUSPENDED" })).toBe('{\n  "from": "ACTIVE",\n  "to": "SUSPENDED"\n}');
  });
});
