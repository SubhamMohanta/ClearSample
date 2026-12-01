"use client";

import { signIn } from "next-auth/react";

export type SignInOutcome = "ok" | "invalid" | "unavailable";

/** What to tell the user for each failed outcome. */
export const SIGN_IN_MESSAGES: Record<Exclude<SignInOutcome, "ok">, string> = {
  // Same message for an unknown email, a wrong password and a suspended
  // account, so the form never reveals which emails are registered.
  invalid: "Incorrect email or password.",
  unavailable:
    "Couldn't sign in right now. If you've tried several times, wait 15 minutes and try again.",
};

/**
 * Signs in through Auth.js's credentials endpoint without a page redirect.
 *
 * Going through the endpoint (rather than a server action) keeps the
 * per-address attempt limit on /api/auth/callback/credentials in force.
 *
 * Auth.js's `signIn()` throws instead of returning an error when that limit
 * answers 429, so a thrown error is reported as "unavailable".
 */
export async function signInWithCredentials(credentials: {
  email: string;
  password: string;
}): Promise<SignInOutcome> {
  try {
    const result = await signIn("credentials", { ...credentials, redirect: false });
    if (result?.error === "CredentialsSignin") return "invalid";
    if (!result || result.error || !result.ok) return "unavailable";
    return "ok";
  } catch {
    return "unavailable";
  }
}
