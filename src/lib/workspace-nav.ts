import type { Role } from "@/generated/prisma/enums";
import { DASHBOARD_BY_ROLE, ROUTES } from "./routes";

export type WorkspaceSection = {
  label: string;
  href: string;
  description: string;
  /**
   * The build phase that delivers this section. While set, the section is
   * shown as "not built yet" instead of a link, so nobody lands on a 404.
   * Delete it when the phase ships.
   */
  comingIn?: string;
};

export type Workspace = { title: string; sections: WorkspaceSection[] };

const overview = (role: Role): WorkspaceSection => ({
  label: "Overview",
  href: DASHBOARD_BY_ROLE[role],
  description: "Your account at a glance.",
});

/** Navigation for each role's workspace, shared by the sidebar and the overview pages. */
export const WORKSPACES: Record<Role, Workspace> = {
  PRODUCER: {
    title: "Producer workspace",
    sections: [
      overview("PRODUCER"),
      {
        label: "Catalogue",
        href: ROUTES.samples,
        description: "Search samples by genre, BPM, key and price.",
      },
      {
        label: "Requests",
        href: "/producer/requests",
        description: "Send clearance requests and negotiate offers.",
      },
      {
        label: "Licenses",
        href: "/producer/licenses",
        description: "Approved licenses and their agreed terms.",
      },
      {
        label: "Profile",
        href: "/producer/profile",
        description: "Your display name, bio and preferred genres.",
      },
    ],
  },
  RIGHTS_HOLDER: {
    title: "Rights holder workspace",
    sections: [
      overview("RIGHTS_HOLDER"),
      {
        label: "Samples",
        href: "/rights-holder/samples",
        description: "List your samples with prices and conditions.",
      },
      {
        label: "Requests",
        href: "/rights-holder/requests",
        description: "Review requests, send offers or decline.",
      },
      {
        label: "Verification",
        href: "/rights-holder/verification",
        description: "Submit ownership evidence for review.",
      },
      {
        label: "Profile",
        href: "/rights-holder/profile",
        description: "Your organization name and bio.",
      },
    ],
  },
  ADMIN: {
    title: "Admin workspace",
    sections: [
      overview("ADMIN"),
      {
        label: "Verifications",
        href: "/admin/verifications",
        description: "Review rights holders' ownership evidence.",
        comingIn: "Phase 6",
      },
      {
        label: "Users",
        href: "/admin/users",
        description: "Find accounts and suspend or restore them.",
        comingIn: "Phase 6",
      },
      {
        label: "Disputes",
        href: "/admin/disputes",
        description: "Resolve disputes raised on licenses.",
        comingIn: "Phase 6",
      },
      {
        label: "Audit log",
        href: "/admin/audit-logs",
        description: "Every important action, in order.",
        comingIn: "Phase 6",
      },
    ],
  },
};

/** True when `href` is the current page or one of its sub-pages. Overview pages match exactly. */
export function isSectionActive(pathname: string, href: string, isOverview: boolean): boolean {
  if (isOverview) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}
