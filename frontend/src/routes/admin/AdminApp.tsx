import { Link, Route, Routes } from "react-router";
import { AdminGate } from "@/components/admin/AdminLayout";
import "@/styles/admin.css";
import "@/styles/admin-care.css";
import { AdminOnlyRoute, ComingSoonPage } from "@/routes/admin/ComingSoon";
import { CollectionEditorPage, CollectionsPage } from "@/routes/admin/CollectionsPages";
import { CustomersPage } from "@/routes/admin/CustomersPage";
import { FeaturedPage } from "@/routes/admin/FeaturedPage";
import { OrderDetailPage } from "@/routes/admin/OrderDetailPage";
import { OrdersPage } from "@/routes/admin/OrdersPage";
import { ProductEditorPage } from "@/routes/admin/ProductEditor";
import { ProductsPage } from "@/routes/admin/ProductsPage";
import { ReturnsPage } from "@/routes/admin/ReturnsPage";
import { ReviewsPage } from "@/routes/admin/ReviewsPage";
import { SummaryPage } from "@/routes/admin/SummaryPage";

function AdminNotFound() {
  return (
    <div className="adm-forbidden">
      <h1 className="adm-title">Page not found</h1>
      <p className="adm-lede">There is nothing at this admin address.</p>
      <Link to="/admin" className="btn btn--primary">
        <span className="btn__label">Back to summary</span>
      </Link>
    </div>
  );
}

/** The whole admin area. Loaded lazily by `App.tsx` for `/admin/*`; routes are absolute because it renders outside the storefront shell. */
export function AdminApp() {
  return (
    <AdminGate>
      <Routes>
        <Route path="/admin" element={<SummaryPage />} />
        <Route path="/admin/analytics" element={<ComingSoonPage title="Analytics" />} />
        <Route path="/admin/products" element={<ProductsPage />} />
        <Route path="/admin/products/new" element={<ProductEditorPage />} />
        <Route path="/admin/products/:id" element={<ProductEditorPage />} />
        <Route path="/admin/collections" element={<CollectionsPage />} />
        <Route path="/admin/collections/new" element={<CollectionEditorPage />} />
        <Route path="/admin/collections/:id" element={<CollectionEditorPage />} />
        <Route path="/admin/featured" element={<FeaturedPage />} />
        <Route path="/admin/orders" element={<OrdersPage />} />
        <Route path="/admin/orders/:id" element={<OrderDetailPage />} />
        <Route path="/admin/returns" element={<ReturnsPage />} />
        <Route path="/admin/returns/:id" element={<ReturnsPage />} />
        <Route path="/admin/customers" element={<CustomersPage />} />
        <Route path="/admin/customers/:id" element={<CustomersPage />} />
        <Route path="/admin/reviews" element={<ReviewsPage />} />
        <Route
          path="/admin/team"
          element={
            <AdminOnlyRoute title="Team">
              <ComingSoonPage title="Team" />
            </AdminOnlyRoute>
          }
        />
        <Route
          path="/admin/audit"
          element={
            <AdminOnlyRoute title="Audit log">
              <ComingSoonPage title="Audit log" />
            </AdminOnlyRoute>
          }
        />
        <Route path="*" element={<AdminNotFound />} />
      </Routes>
    </AdminGate>
  );
}
