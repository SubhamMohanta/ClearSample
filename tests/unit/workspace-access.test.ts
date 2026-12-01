import { describe, expect, it } from "vitest";
import { getWorkspaceRedirect } from "@/lib/workspace-access";
import { isSectionActive, WORKSPACES } from "@/lib/workspace-nav";

const active = (role: "PRODUCER" | "RIGHTS_HOLDER" | "ADMIN") =>
  ({ role, accountStatus: "ACTIVE" }) as const;

describe("getWorkspaceRedirect", () => {
  it("sends signed-out visitors to the login page", () => {
    expect(getWorkspaceRedirect(null, "PRODUCER")).toBe("/login");
  });

  it("treats a suspended account as signed out", () => {
    expect(getWorkspaceRedirect({ role: "PRODUCER", accountStatus: "SUSPENDED" }, "PRODUCER")).toBe(
      "/login",
    );
  });

  it("lets a user into their own workspace", () => {
    expect(getWorkspaceRedirect(active("PRODUCER"), "PRODUCER")).toBeNull();
    expect(getWorkspaceRedirect(active("RIGHTS_HOLDER"), "RIGHTS_HOLDER")).toBeNull();
    expect(getWorkspaceRedirect(active("ADMIN"), "ADMIN")).toBeNull();
  });

  it("sends a user who opens another role's workspace to their own", () => {
    expect(getWorkspaceRedirect(active("PRODUCER"), "ADMIN")).toBe("/producer");
    expect(getWorkspaceRedirect(active("RIGHTS_HOLDER"), "PRODUCER")).toBe("/rights-holder");
    expect(getWorkspaceRedirect(active("ADMIN"), "RIGHTS_HOLDER")).toBe("/admin");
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
