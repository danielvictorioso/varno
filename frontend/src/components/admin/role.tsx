import { createContext, useContext, type ReactNode } from "react";
import type { Role, User } from "@/api/types";

export type AdminRole = "staff" | "admin";

const RoleContext = createContext<AdminRole | null>(null);

/** The admin area role of a user: `admin` wins over `staff`; anyone else has none. */
export function adminRoleOf(user: Pick<User, "roles"> | null | undefined): AdminRole | null {
  const roles: Role[] = user?.roles ?? [];
  if (roles.includes("admin")) return "admin";
  if (roles.includes("staff")) return "staff";
  return null;
}

export function AdminRoleProvider({ role, children }: { role: AdminRole; children: ReactNode }) {
  return <RoleContext.Provider value={role}>{children}</RoleContext.Provider>;
}

/** `role` is `staff` or `admin`; `isAdmin` gates refunds, team and the audit log. */
export function useAdminRole(): { role: AdminRole; isAdmin: boolean } {
  const role = useContext(RoleContext);
  if (!role) throw new Error("useAdminRole must be used inside AdminRoleProvider");
  return { role, isAdmin: role === "admin" };
}

/** Renders `fallback` (default nothing) unless the signed-in role is admin. */
export function AdminOnly({ children, fallback = null }: { children: ReactNode; fallback?: ReactNode }) {
  const { isAdmin } = useAdminRole();
  return isAdmin ? <>{children}</> : <>{fallback}</>;
}
