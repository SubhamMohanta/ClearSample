import { describe, expect, it } from "vitest";
import { getWorkspaceRedirect } from "@/lib/workspace-access";
import { isSectionActive, WORKSPACES } from "@/lib/workspace-nav";

const active = (role: "PRODUCER" | "RIGHTS_HOLDER" | "ADMIN") =>
  ({ role, accountStatus: "ACTIVE" }) as const;

describe("getWorkspaceRedirect", () => {
  it("sends signed-out visitors to the login page", () => {
    expect(getWorkspaceRedirect(null, "PRODUCER")).toBe("/login");
  });

  it("carries the requested page as callbackUrl", () => {
    expect(getWorkspaceRedirect(null, "PRODUCER", "/producer")).toBe("/login?callbackUrl=%2Fproducer");
    expect(getWorkspaceRedirect(null, "ADMIN", "/admin/users?page=2")).toBe(
      "/login?callbackUrl=%2Fadmin%2Fusers%3Fpage%3D2",
    );
  });

  it("treats a suspended account as signed out", () => {
    expect(getWorkspaceRedirect({ role: "PRODUCER", accountStatus: "SUSPENDED" }, "PRODUCER")).toBe(
      "/login",
    );
  });

  it("lets a user into their own workspace", () => {
    expect(getWorkspaceRedirect(active("PRODUCER"), "PRODUCER", "/producer")).toBeNull();
    expect(getWorkspaceRedirect(active("RIGHTS_HOLDER"), "RIGHTS_HOLDER")).toBeNull();
    expect(getWorkspaceRedirect(active("ADMIN"), "ADMIN")).toBeNull();
  });

  it("sends a user who opens another role's workspace to the catalogue", () => {
    expect(getWorkspaceRedirect(active("PRODUCER"), "ADMIN", "/admin")).toBe("/samples");
    expect(getWorkspaceRedirect(active("RIGHTS_HOLDER"), "PRODUCER")).toBe("/samples");
    expect(getWorkspaceRedirect(active("ADMIN"), "RIGHTS_HOLDER")).toBe("/samples");
  });
});

describe("workspace navigation", () => {
  it("starts every workspace with its own overview page", () => {
    expect(WORKSPACES.PRODUCER.sections[0]?.href).toBe("/producer");
    expect(WORKSPACES.RIGHTS_HOLDER.sections[0]?.href).toBe("/rights-holder");
    expect(WORKSPACES.ADMIN.sections[0]?.href).toBe("/admin");
  });

  it("matches overview pages exactly and other sections by prefix", () => {
    expect(isSectionActive("/producer", "/producer", true)).toBe(true);
    expect(isSectionActive("/producer/requests", "/producer", true)).toBe(false);
    expect(isSectionActive("/producer/requests/42", "/producer/requests", false)).toBe(true);
    expect(isSectionActive("/producer/requests-old", "/producer/requests", false)).toBe(false);
  });
});
