import { describe, expect, it } from "vitest";
import {
  isSelfRegisterRole,
  loginFormSchema,
  registerFormSchema,
} from "@/components/features/auth/auth-schemas";

const validRegistration = {
  name: "Ada Producer",
  email: "ada@example.com",
  password: "a long enough passphrase",
  confirmPassword: "a long enough passphrase",
  role: "PRODUCER",
};

/** The field paths a failed parse complains about. */
function failingFields(result: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) {
  return (result.error?.issues ?? []).map((issue) => issue.path.join("."));
}

describe("loginFormSchema", () => {
  it("accepts an email and a password, trimming the email", () => {
    const result = loginFormSchema.safeParse({ email: "  ada@example.com ", password: "x" });
    expect(result.success).toBe(true);
    expect(result.data?.email).toBe("ada@example.com");
  });

  it("asks for both fields", () => {
    const result = loginFormSchema.safeParse({ email: "", password: "" });
    expect(failingFields(result)).toEqual(expect.arrayContaining(["email", "password"]));
  });

  it("rejects a malformed email", () => {
    expect(failingFields(loginFormSchema.safeParse({ email: "ada", password: "x" }))).toEqual([
      "email",
    ]);
  });
});

describe("registerFormSchema", () => {
  it("accepts a complete registration", () => {
    expect(registerFormSchema.safeParse(validRegistration).success).toBe(true);
  });

  it("requires the confirmation to match the password", () => {
    const result = registerFormSchema.safeParse({ ...validRegistration, confirmPassword: "different" });
    expect(failingFields(result)).toEqual(["confirmPassword"]);
  });

  it("applies the backend's password rule (at least 10 characters)", () => {
    const result = registerFormSchema.safeParse({
      ...validRegistration,
      password: "short",
      confirmPassword: "short",
    });
    expect(failingFields(result)).toEqual(["password"]);
  });

  it("never accepts ADMIN as a self-chosen role", () => {
    const result = registerFormSchema.safeParse({ ...validRegistration, role: "ADMIN" });
    expect(failingFields(result)).toEqual(["role"]);
    expect(isSelfRegisterRole("ADMIN")).toBe(false);
    expect(isSelfRegisterRole("RIGHTS_HOLDER")).toBe(true);
  });
});
