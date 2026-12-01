import type { VerificationStatus } from "@/generated/prisma/enums";
import { VERIFICATION_STATUS_META, VerificationStatusBadge } from "./status-badge";

/**
 * A rights holder's verification status, worded so an unverified claim can
 * never be read as verified.
 *
 * Only VERIFIED gets the green "Verified" tag. Every other status shows its
 * own tag and, with `withNote`, a plain-text "ownership not verified" line,
 * so the meaning does not depend on colour alone.
 */
export function VerificationBadge({
  status,
  size = "sm",
  withNote = false,
}: {
  status: VerificationStatus;
  size?: "sm" | "md";
  withNote?: boolean;
}) {
  const isVerified = status === "VERIFIED";

  return (
    <span className="inline-flex flex-wrap items-center gap-2" title={VERIFICATION_STATUS_META[status].description}>
      <VerificationStatusBadge status={status} size={size} />
      {withNote && !isVerified ? (
        <span className="text-xs text-muted">Ownership not verified by ClearSample</span>
      ) : null}
    </span>
  );
}
