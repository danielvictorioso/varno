import { Link, Route, Routes } from "react-router";
import { AdminGate } from "@/components/admin/AdminLayout";
import "@/styles/admin.css";
import { OrderDetailPage } from "@/routes/admin/OrderDetailPage";
import { OrdersPage } from "@/routes/admin/OrdersPage";
import { ProductEditorPage } from "@/routes/admin/ProductEditor";
import { ProductsPage } from "@/routes/admin/ProductsPage";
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
        <Route path="/admin/products" element={<ProductsPage />} />
        <Route path="/admin/products/new" element={<ProductEditorPage />} />
        <Route path="/admin/products/:id" element={<ProductEditorPage />} />
        <Route path="/admin/orders" element={<OrdersPage />} />
        <Route path="/admin/orders/:id" element={<OrderDetailPage />} />
        <Route path="/admin/reviews" element={<ReviewsPage />} />
        <Route path="*" element={<AdminNotFound />} />
      </Routes>
    </AdminGate>
  );
}
