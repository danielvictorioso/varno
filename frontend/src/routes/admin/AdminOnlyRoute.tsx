import { AdminOnly, useAdminRole } from "@/components/admin/role";
import { EmptyState, PageHead } from "@/components/admin/parts";
import { useDocumentTitle } from "@/lib/useDocumentTitle";

/** Wraps an admin-only route: staff who type the address see a plain notice, never the page. */
export function AdminOnlyRoute({ title, children }: { title: string; children: React.ReactNode }) {
  const { isAdmin } = useAdminRole();
  useDocumentTitle(isAdmin ? undefined : "Admins only");
  return (
    <AdminOnly
      fallback={
        <>
          <PageHead title={title} />
          <EmptyState title="Admins only" body="Your account can use the rest of the admin area. Ask an admin if you need this one." />
        </>
      }
    >
      {children}
    </AdminOnly>
  );
}
