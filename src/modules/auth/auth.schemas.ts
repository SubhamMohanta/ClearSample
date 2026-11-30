import { z } from "zod";

/** Emails are trimmed and lower-cased so "A@B.com" and "a@b.com" are one account. */
export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));

const encoder = new TextEncoder();

/**
 * Password rules: length matters far more than special characters.
 * bcrypt silently ignores everything after 72 bytes, so longer passwords are
 * refused instead of being weakened without the user knowing.
 */
export const passwordSchema = z
  .string()
  .min(10, "Password must be at least 10 characters long.")
  .refine(
    (value) => encoder.encode(value).byteLength <= 72,
    "Password must be at most 72 bytes long.",
  );

/**
 * Registration input.
 *
 * `strictObject` rejects any property that is not listed, so a client cannot
 * sneak in fields such as `accountStatus`. The role is limited to the two
 * roles people may choose themselves: nobody can register as ADMIN.
 */
export const registerSchema = z.strictObject({
  name: z.string().trim().min(2).max(100),
  email: emailSchema,
  password: passwordSchema,
  role: z.enum(["PRODUCER", "RIGHTS_HOLDER"]),
});

export type RegisterInput = z.infer<typeof registerSchema>;

export const credentialsSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(200),
});
