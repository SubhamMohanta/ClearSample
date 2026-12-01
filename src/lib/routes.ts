import type { Role } from "@/generated/prisma/enums";

/**
 * Every page URL in one place, so links cannot drift from the folder
 * structure under src/app. Some pages arrive in later phases; until then
 * these links lead to the "not found" page.
 */
export const ROUTES = {
  home: "/",
  samples: "/samples",
  sample: (id: string) => `/samples/${id}`,
  login: "/login",
  register: "/register",
  producer: "/producer",
  rightsHolder: "/rights-holder",
  admin: "/admin",
} as const;

/** Sections of the landing page, used as #anchors by the navigation. */
export const LANDING_SECTIONS = {
  howItWorks: "how-it-works",
  roles: "roles",
} as const;

/** Where each role lands after logging in. */
export const DASHBOARD_BY_ROLE: Record<Role, string> = {
  PRODUCER: ROUTES.producer,
  RIGHTS_HOLDER: ROUTES.rightsHolder,
  ADMIN: ROUTES.admin,
};
