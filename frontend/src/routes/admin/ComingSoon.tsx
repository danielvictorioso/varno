import { AdminOnly, useAdminRole } from "@/components/admin/role";
import { EmptyState, PageHead } from "@/components/admin/parts";
import { useDocumentTitle } from "@/lib/useDocumentTitle";

/** Holds the route for a screen that ships later in this release. */
export function ComingSoonPage({ title }: { title: string }) {
  useDocumentTitle(title);
  return (
    <>
      <PageHead title={title} />
      <EmptyState title="Coming in this release" body={`${title} is being finished and will appear here. Nothing is lost in the meantime.`} />
    </>
  );
}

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
