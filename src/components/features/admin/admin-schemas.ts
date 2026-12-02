import { z } from "zod";
import type { AccountStatus, Role, VerificationReviewStatus } from "@/generated/prisma/enums";
import type { AuditAction } from "@/modules/audit/audit.repository";

/*
 * Pure helpers for the admin workspace: form schemas, URL filter parsing and
 * display rules. Kept free of React so they can be unit-tested.
 */

// ───────────────────────── Forms ─────────────────────────

/**
 * Review notes for a verification decision. The API only requires notes when
 * rejecting; the admin UI asks for them on approvals too, so every decision
 * on record says why it was made.
 */
export const reviewNotesSchema = z.object({
  reviewNotes: z
    .string()
    .trim()
    .min(1, "Write review notes. They are shown to the rights holder and kept with the decision.")
    .max(2000, "Keep review notes under 2,000 characters."),
});

export type ReviewNotesForm = z.output<typeof reviewNotesSchema>;

/** An optional note for a suspension or reactivation (the API allows up to 1,000 characters). */
export const statusReasonSchema = z.string().trim().max(1000, "Keep the reason under 1,000 characters.");

// ───────────────────────── Filters in the URL ─────────────────────────

const pick = <T extends string>(values: readonly T[], value: string | null): T | undefined =>
  values.find((candidate) => candidate === value);

export function parsePage(value: string | null): number {
  const page = Number(value);
  return Number.isInteger(page) && page > 1 ? page : 1;
}

/** The verification queue's tabs. "APPROVED" is shown as "Verified". */
export const QUEUE_TABS = ["PENDING", "APPROVED", "REJECTED", "ALL"] as const;
export type QueueTab = (typeof QUEUE_TABS)[number];

export const QUEUE_TAB_LABELS: Record<QueueTab, string> = {
  PENDING: "Pending",
  APPROVED: "Verified",
  REJECTED: "Rejected",
  ALL: "All",
};

/** The queue opens on PENDING: that is the work waiting for an admin. */
export function parseQueueTab(value: string | null): QueueTab {
  return pick(QUEUE_TABS, value) ?? "PENDING";
}

export function queueTabToStatus(tab: QueueTab): VerificationReviewStatus | undefined {
  return tab === "ALL" ? undefined : tab;
}

const ROLES = ["PRODUCER", "RIGHTS_HOLDER", "ADMIN"] as const satisfies readonly Role[];
const ACCOUNT_STATUSES = ["ACTIVE", "SUSPENDED"] as const satisfies readonly AccountStatus[];

export type UserListParams = { q: string; role?: Role; status?: AccountStatus; page: number };

export function parseUserParams(params: URLSearchParams): UserListParams {
  return {
    q: (params.get("q") ?? "").trim().slice(0, 100),
    role: pick(ROLES, params.get("role")),
    status: pick(ACCOUNT_STATUSES, params.get("status")),
    page: parsePage(params.get("page")),
  };
}

/** Every action the backend writes to the audit log, with a readable label. */
export const AUDIT_ACTION_LABELS = {
  USER_REGISTERED: "User registered",
  USER_STATUS_CHANGED: "Account status changed",
  SAMPLE_CREATED: "Sample created",
  SAMPLE_UPDATED: "Sample updated",
  SAMPLE_DELETED: "Sample deleted",
  VERIFICATION_SUBMITTED: "Verification submitted",
  VERIFICATION_REVIEWED: "Verification reviewed",
  LICENSING_REQUEST_CREATED: "Request created",
  LICENSING_REQUEST_STATUS_CHANGED: "Request status changed",
  OFFER_CREATED: "Offer created",
  LICENSE_ISSUED: "License issued",
  LICENSE_REVOKED: "License revoked",
  DISPUTE_RAISED: "Dispute raised",
  DISPUTE_UPDATED: "Dispute updated",
} as const satisfies Record<AuditAction, string>;

export const AUDIT_ACTIONS = Object.keys(AUDIT_ACTION_LABELS) as AuditAction[];

/** The entity types the backend records (see the recordAudit calls in src/modules). */
export const AUDIT_ENTITY_TYPES = [
  "User",
  "Sample",
  "RightsVerification",
  "LicensingRequest",
  "Offer",
  "License",
  "Dispute",
] as const;

export const ENTITY_TYPE_LABELS: Record<(typeof AUDIT_ENTITY_TYPES)[number], string> = {
  User: "User",
  Sample: "Sample",
  RightsVerification: "Verification",
  LicensingRequest: "Licensing request",
  Offer: "Offer",
  License: "License",
  Dispute: "Dispute",
};

/** A readable label for an action, falling back to the raw value for anything new. */
export function auditActionLabel(action: string): string {
  return (AUDIT_ACTION_LABELS as Record<string, string>)[action] ?? action;
}

export function entityTypeLabel(entityType: string): string {
  return (ENTITY_TYPE_LABELS as Record<string, string>)[entityType] ?? entityType;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AuditLogParams = {
  action?: AuditAction;
  entityType?: (typeof AUDIT_ENTITY_TYPES)[number];
  entityId?: string;
  actorId?: string;
  page: number;
};

/**
 * Reads the audit log filters from the URL. Values the API would reject
 * (an actor id that is not a UUID, an over-long entity id) are dropped
 * instead of turning the whole page into a validation error.
 */
export function parseAuditParams(params: URLSearchParams): AuditLogParams {
  const entityId = (params.get("entityId") ?? "").trim();
  const actorId = (params.get("actorId") ?? "").trim();
  return {
    action: pick(AUDIT_ACTIONS, params.get("action")),
    entityType: pick(AUDIT_ENTITY_TYPES, params.get("entityType")),
    entityId: entityId && entityId.length <= 64 ? entityId : undefined,
    actorId: UUID.test(actorId) ? actorId : undefined,
    page: parsePage(params.get("page")),
  };
}

/**
 * Builds `pathname?query` from filter values, leaving out empty ones and
 * page 1, so URLs stay short and shareable.
 */
export function buildFilterHref(pathname: string, values: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === "") continue;
    if (key === "page" && Number(value) <= 1) continue;
    params.set(key, String(value));
  }
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

// ───────────────────────── Display rules ─────────────────────────

/**
 * An evidence reference as a link target, or null when it must not be a link.
 * Only absolute http(s) URLs qualify: `javascript:`, `data:` and anything
 * else is shown as plain text, never as something clickable.
 */
export function safeExternalUrl(reference: string | null | undefined): string | null {
  if (!reference) return null;
  try {
    const url = new URL(reference.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

/** Audit metadata as indented JSON, or null when there is nothing to show. */
export function formatMetadata(metadata: unknown): string | null {
  if (metadata === null || metadata === undefined) return null;
  if (typeof metadata === "object" && Object.keys(metadata).length === 0) return null;
  return JSON.stringify(metadata, null, 2);
}

/**
 * Whether the admin may change this account's status, and why not. The API
 * refuses changes to the admin's own account (it could lock the platform out
 * of its last admin), so the UI disables that control up front.
 */
export function accountStatusControl(
  user: { id: string; accountStatus: AccountStatus },
  currentUserId: string,
): { allowed: boolean; next: AccountStatus; label: string; reason?: string } {
  const next: AccountStatus = user.accountStatus === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
  const label = next === "SUSPENDED" ? "Suspend" : "Reactivate";
  if (user.id === currentUserId) {
    return { allowed: false, next, label, reason: "This is your account. Another admin must change its status." };
  }
  return { allowed: true, next, label };
}
