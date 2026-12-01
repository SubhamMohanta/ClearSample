import { z } from "zod";
import { passwordSchema } from "@/modules/auth/auth.schemas";

/*
 * Form validation for the login and register pages.
 *
 * These run in the browser for instant feedback only. The server validates
 * everything again. The password rule is imported from the backend schema so
 * both sides always agree on it.
 */

const emailField = z
  .string()
  .trim()
  .min(1, "Enter your email address.")
  .max(254, "That email address is too long.")
  .pipe(z.email("Enter a valid email address."));

export const loginFormSchema = z.object({
  email: emailField,
  password: z.string().min(1, "Enter your password."),
});

export type LoginFormValues = z.input<typeof loginFormSchema>;

/** The two roles people may choose. ADMIN accounts are never self-registered. */
export const SELF_REGISTER_ROLES = ["PRODUCER", "RIGHTS_HOLDER"] as const;
export type SelfRegisterRole = (typeof SELF_REGISTER_ROLES)[number];

export function isSelfRegisterRole(value: unknown): value is SelfRegisterRole {
  return typeof value === "string" && (SELF_REGISTER_ROLES as readonly string[]).includes(value);
}

export const registerFormSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters.")
      .max(100, "Name must be at most 100 characters."),
    email: emailField,
    password: passwordSchema,
    confirmPassword: z.string().min(1, "Re-enter your password."),
    role: z.enum(SELF_REGISTER_ROLES, { message: "Choose an account type." }),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords don't match.",
  });

/** What the form holds while editing, and what the schema returns once valid. */
export type RegisterFormValues = z.input<typeof registerFormSchema>;
export type RegisterFormOutput = z.output<typeof registerFormSchema>;
