import type { AdminRole } from "@/components/admin/role";

export type NavItem = { to: string; label: string; end?: boolean; adminOnly?: boolean };
export type NavGroup = { label: string; items: NavItem[] };

/** Sidebar groups per spec 7.7. */
export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Overview",
    items: [
      { to: "/admin", label: "Dashboard", end: true },
      { to: "/admin/analytics", label: "Analytics" },
    ],
  },
  {
    label: "Catalog",
    items: [
      { to: "/admin/products", label: "Products" },
      { to: "/admin/collections", label: "Collections" },
      { to: "/admin/featured", label: "Featured" },
    ],
  },
  {
    label: "Sales",
    items: [
      { to: "/admin/orders", label: "Orders" },
      { to: "/admin/returns", label: "Returns" },
      { to: "/admin/customers", label: "Customers" },
    ],
  },
  { label: "Content", items: [{ to: "/admin/reviews", label: "Reviews" }] },
  {
    label: "Settings",
    items: [
      { to: "/admin/team", label: "Team", adminOnly: true },
      { to: "/admin/audit", label: "Audit log", adminOnly: true },
    ],
  },
];

/** The groups this role may see; groups left empty are dropped. */
export function navFor(role: AdminRole): NavGroup[] {
  return NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => !i.adminOnly || role === "admin") })).filter((g) => g.items.length > 0);
}
