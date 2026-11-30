import { getPrisma } from "@/lib/prisma";
import type { AuthUser } from "@/modules/auth/session";
import { type PublicUser, updateUserName } from "./users.repository";
import type { UpdateMeInput } from "./users.schemas";

/**
 * Updates the caller's own account.
 * The id always comes from the session, never from the request, so a user
 * cannot edit somebody else's account by sending a different id.
 */
export function updateMe(actor: AuthUser, input: UpdateMeInput): Promise<PublicUser> {
  return updateUserName(getPrisma(), actor.id, input.name);
}
