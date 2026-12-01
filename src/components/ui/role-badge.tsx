import { Chip } from "@heroui/react";
import type { Role } from "@/generated/prisma/enums";

export const ROLE_LABELS: Record<Role, string> = {
  PRODUCER: "Producer",
  RIGHTS_HOLDER: "Rights holder",
  ADMIN: "Admin",
};

const ROLE_COLORS = {
  PRODUCER: "accent",
  RIGHTS_HOLDER: "success",
  ADMIN: "danger",
} as const satisfies Record<Role, "accent" | "success" | "danger">;

/** A stamped tag showing an account's role. */
export function RoleBadge({ role, size = "md" }: { role: Role; size?: "sm" | "md" }) {
  return (
    <Chip color={ROLE_COLORS[role]} variant="soft" size={size}>
      <Chip.Label>{ROLE_LABELS[role]}</Chip.Label>
    </Chip>
  );
}
