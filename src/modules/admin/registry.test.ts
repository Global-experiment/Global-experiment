import { describe, expect, it } from "vitest";
import { PERMISSIONS, ROLE_PERMISSIONS } from "../../../apps/api/src/access-control/permissions";
import { activeModuleKey, ADMIN_MODULES, filterModules, modulesFor, type AdminModule } from "./registry";

describe("admin module registry", () => {
  it("lists the Desktop menu destinations (Figma, 1 Master) once and in order", () => {
    expect(ADMIN_MODULES.map((entry) => entry.label)).toEqual([
      "Home",
      "Feedbacks and issues",
      "Documentation",
      "Treasury",
      "People",
      "Organizations",
      "Services",
      "Permissions",
      "Accounts",
      "Expertise",
      "Fields",
      "Domains",
      "History",
    ]);
    expect(new Set(ADMIN_MODULES.map((entry) => entry.href)).size).toBe(ADMIN_MODULES.length);
    expect(new Set(ADMIN_MODULES.map((entry) => entry.key)).size).toBe(ADMIN_MODULES.length);
  });

  it("lists a module only once it is live (ADR 024): the active flag, not the menu, switches it on", () => {
    // A made-up module after Home, to show the switch.
    const upcoming: AdminModule = { key: "upcoming", label: "Upcoming", icon: "home", href: "/admin/upcoming", active: false };
    const modules = [ADMIN_MODULES[0]!, upcoming, ...ADMIN_MODULES.slice(1)];
    const owner = new Set(ROLE_PERMISSIONS.owner);
    expect(modulesFor(modules, owner).map((entry) => entry.key)).not.toContain("upcoming");
    const live = modules.map((entry) => (entry.key === "upcoming" ? { ...entry, active: true } : entry));
    expect(
      modulesFor(live, owner)
        .map((entry) => entry.key)
        .slice(0, 3),
    ).toEqual(["home", "upcoming", "feedback"]);
    expect(ADMIN_MODULES.every((entry) => entry.active)).toBe(true);
  });

  it("uses permissions defined by the API", () => {
    for (const entry of ADMIN_MODULES) {
      if (entry.permission) expect(Object.keys(PERMISSIONS), entry.key).toContain(entry.permission);
    }
  });

  it("shows each role only the modules it can read", () => {
    const menu = (role: keyof typeof ROLE_PERMISSIONS) => modulesFor(ADMIN_MODULES, new Set(ROLE_PERMISSIONS[role])).map((entry) => entry.key);
    expect(menu("owner")).toEqual(ADMIN_MODULES.map((entry) => entry.key));
    const moderator = menu("moderation");
    for (const hidden of ["treasury", "services", "permissions", "accounts"]) expect(moderator, hidden).not.toContain(hidden);
    for (const shown of ["home", "feedback", "people", "history", "expertise"]) expect(moderator, shown).toContain(shown);
    expect(menu("treasury")).toEqual(expect.arrayContaining(["treasury", "services", "permissions"]));
    expect(menu("treasury")).not.toContain("accounts");
    expect(menu("compliance")).toContain("accounts");
    expect(modulesFor(ADMIN_MODULES, new Set())).toEqual([]);
  });

  it("highlights one row per page, including sub-pages and pages that belong to a module", () => {
    expect(activeModuleKey(ADMIN_MODULES, "/admin/organizations")).toBe("organizations");
    expect(activeModuleKey(ADMIN_MODULES, "/admin/organizations/12")).toBe("organizations");
    expect(activeModuleKey(ADMIN_MODULES, "/admin/imports")).toBe("people");
    expect(activeModuleKey(ADMIN_MODULES, "/admin/history")).toBe("history");
    expect(activeModuleKey(ADMIN_MODULES, "/admin/feedback/0b0c6c0e-5a3c-4c7e-9a52-3a4d6d1c2f10")).toBe("feedback");
    expect(activeModuleKey(ADMIN_MODULES, "/admin/peoplex")).toBeUndefined();
    expect(activeModuleKey(ADMIN_MODULES, "/admin/profile")).toBeUndefined();
  });

  it("filters by label while preserving the destination order", () => {
    expect(filterModules(ADMIN_MODULES, " ORGAN ").map((entry) => entry.key)).toEqual(["organizations"]);
    expect(filterModules(ADMIN_MODULES, "zzz")).toEqual([]);
    expect(filterModules(ADMIN_MODULES, "")).toEqual(ADMIN_MODULES);
  });
});
