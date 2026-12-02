import { Chip } from "@heroui/react";
import {
  ArrowLeftRight,
  Ban,
  CircleCheck,
  CircleX,
  Clock,
  type LucideIcon,
  ScanSearch,
  Send,
  ShieldAlert,
  ShieldCheck,
  ShieldEllipsis,
  ShieldX,
  TimerOff,
  UserCheck,
  UserX,
} from "lucide-react";
import type {
  AccountStatus,
  LicensingRequestStatus,
  VerificationReviewStatus,
  VerificationStatus,
} from "@/generated/prisma/enums";

/**
 * Status badges for the two state machines users see most:
 * licensing requests and rights-holder verification.
 *
 * Every status has a colour AND an icon AND a text label, so the meaning
 * never depends on colour alone (accessibility for colour-blind users).
 * The status names come from the Prisma enums, so a new backend status is a
 * compile error here until it gets a badge.
 */

type ChipColor = "default" | "accent" | "success" | "warning" | "danger";

export type StatusMeta = {
  label: string;
  /** One sentence explaining the status, for legends and tooltips. */
  description: string;
  color: ChipColor;
  icon: LucideIcon;
};

export const LICENSING_STATUS_META: Record<LicensingRequestStatus, StatusMeta> = {
  PENDING: {
    label: "Pending",
    description: "Sent by the producer and waiting for the rights holder to open it.",
    color: "default",
    icon: Clock,
  },
  UNDER_REVIEW: {
    label: "Under review",
    description: "The rights holder is reviewing the intended usage and proposed price.",
    color: "accent",
    icon: ScanSearch,
  },
  OFFER_SENT: {
    label: "Offer sent",
    description: "The rights holder proposed terms. The producer can accept, counter or cancel.",
    color: "warning",
    icon: Send,
  },
  COUNTER_OFFERED: {
    label: "Counteroffered",
    description: "The producer proposed different terms. Only the rights holder can accept them.",
    color: "warning",
    icon: ArrowLeftRight,
  },
  APPROVED: {
    label: "Approved",
    description: "Both sides agreed. A license record with the agreed price and terms exists.",
    color: "success",
    icon: CircleCheck,
  },
  REJECTED: {
    label: "Rejected",
    description: "The rights holder declined. No permission was granted.",
    color: "danger",
    icon: CircleX,
  },
  CANCELLED: {
    label: "Cancelled",
    description: "The producer withdrew the request. No permission was granted.",
    color: "default",
    icon: Ban,
  },
  EXPIRED: {
    label: "Expired",
    description: "Nobody acted before the deadline. Silence never grants permission.",
    color: "default",
    icon: TimerOff,
  },
};

/** The verification status shown on a rights holder's public profile. */
export const VERIFICATION_STATUS_META: Record<VerificationStatus, StatusMeta> = {
  UNVERIFIED: {
    label: "Unverified",
    description: "No ownership evidence has been reviewed. Treat rights claims with care.",
    color: "default",
    icon: ShieldAlert,
  },
  PENDING: {
    label: "Verification pending",
    description: "Ownership evidence was submitted and is waiting for an admin's review.",
    color: "warning",
    icon: ShieldEllipsis,
  },
  VERIFIED: {
    label: "Verified",
    description: "An admin reviewed this rights holder's ownership evidence and approved it.",
    color: "success",
    icon: ShieldCheck,
  },
  REJECTED: {
    label: "Verification rejected",
    description: "The submitted evidence was not accepted. Rights claims are not verified.",
    color: "danger",
    icon: ShieldX,
  },
};

/** The state of one verification submission in the admin review queue. */
export const VERIFICATION_REVIEW_META: Record<VerificationReviewStatus, StatusMeta> = {
  PENDING: {
    label: "Awaiting review",
    description: "Not reviewed by an admin yet.",
    color: "warning",
    icon: ShieldEllipsis,
  },
  APPROVED: {
    label: "Approved",
    description: "An admin accepted the evidence.",
    color: "success",
    icon: ShieldCheck,
  },
  REJECTED: {
    label: "Rejected",
    description: "An admin rejected the evidence and left review notes.",
    color: "danger",
    icon: ShieldX,
  },
};

/** Whether an account can sign in. */
export const ACCOUNT_STATUS_META: Record<AccountStatus, StatusMeta> = {
  ACTIVE: {
    label: "Active",
    description: "The account can sign in and use its workspace.",
    color: "success",
    icon: UserCheck,
  },
  SUSPENDED: {
    label: "Suspended",
    description: "An admin suspended the account. It is signed out and cannot sign in.",
    color: "danger",
    icon: UserX,
  },
};

type BadgeSize = "sm" | "md" | "lg";

function MetaBadge({ meta, size = "sm" }: { meta: StatusMeta; size?: BadgeSize }) {
  const Icon = meta.icon;
  return (
    <Chip color={meta.color} variant="soft" size={size}>
      <Icon aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={2.25} />
      <Chip.Label>{meta.label}</Chip.Label>
    </Chip>
  );
}

export function LicensingStatusBadge({
  status,
  size,
}: {
  status: LicensingRequestStatus;
  size?: BadgeSize;
}) {
  return <MetaBadge meta={LICENSING_STATUS_META[status]} size={size} />;
}

export function VerificationStatusBadge({
  status,
  size,
}: {
  status: VerificationStatus;
  size?: BadgeSize;
}) {
  return <MetaBadge meta={VERIFICATION_STATUS_META[status]} size={size} />;
}

export function VerificationReviewBadge({
  status,
  size,
}: {
  status: VerificationReviewStatus;
  size?: BadgeSize;
}) {
  return <MetaBadge meta={VERIFICATION_REVIEW_META[status]} size={size} />;
}

export function AccountStatusBadge({ status, size }: { status: AccountStatus; size?: BadgeSize }) {
  return <MetaBadge meta={ACCOUNT_STATUS_META[status]} size={size} />;
}
