import type { Role } from "@/generated/prisma/enums";

/**
 * Starter questions shown in an empty conversation, by who is asking.
 * Each one is answerable with the assistant's read-only tools for that role.
 * Prices are in rupees, the catalogue's currency.
 */
export type AssistantAudience = Role | "GUEST";

export const STARTER_PROMPTS: Record<AssistantAudience, readonly string[]> = {
  GUEST: [
    "Find verified samples under ₹600",
    "Master vs. publishing rights?",
    "Does silence mean clearance?",
  ],
  PRODUCER: [
    "Show my active licensing requests",
    "Summarize my latest counteroffer",
    "Find samples around 90 BPM",
  ],
  RIGHTS_HOLDER: [
    "Show my incoming licensing requests",
    "How does verification work?",
    "Explain licensing states",
  ],
  ADMIN: ["Explain verification criteria", "Explain licensing state transitions"],
};

export function starterPromptsFor(role: Role | null | undefined): readonly string[] {
  return STARTER_PROMPTS[role ?? "GUEST"];
}
