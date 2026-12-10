import { AnimatePresence, motion } from "motion/react";
import { lazy, Suspense, useEffect } from "react";
import { Route, Routes, useLocation } from "react-router";
import { Footer } from "@/components/shell/Footer";
import { Header } from "@/components/shell/Header";
import { CartDrawer } from "@/features/cart/CartDrawer";
import { AuthPage } from "@/routes/auth/AuthForm";
import { CartPage } from "@/routes/cart/CartPage";
import { CompareTray } from "@/components/catalog/CompareTray";
import { CategoryPage } from "@/routes/category/CategoryPage";
import { HomePage } from "@/routes/home/HomePage";
import { NotFoundPage } from "@/routes/NotFoundPage";
import { SearchPage } from "@/routes/search/SearchPage";
import { ProductPage } from "@/routes/product/ProductPage";

// Routes after the browse loop are split out so the entry bundle (and LCP on /, /search and product pages) stays small.
const AccountRoutes = lazy(() => import("@/routes/account/AccountRoutes").then((m) => ({ default: m.AccountRoutes })));
const CheckoutPage = lazy(() => import("@/routes/checkout/CheckoutPage").then((m) => ({ default: m.CheckoutPage })));
const ConfirmationPage = lazy(() => import("@/routes/checkout/ConfirmationPage").then((m) => ({ default: m.ConfirmationPage })));
const ReturnFlowPage = lazy(() => import("@/routes/orders/ReturnFlowPage").then((m) => ({ default: m.ReturnFlowPage })));
const OrderDetailPage = lazy(() => import("@/routes/orders/OrdersPages").then((m) => ({ default: m.OrderDetailPage })));

const CollectionsPage = lazy(() => import("@/routes/collections/CollectionsPage").then((m) => ({ default: m.CollectionsPage })));
const CollectionPage = lazy(() => import("@/routes/collections/CollectionPage").then((m) => ({ default: m.CollectionPage })));
const ComparePage = lazy(() => import("@/routes/compare/ComparePage").then((m) => ({ default: m.ComparePage })));
const SizingGuidePage = lazy(() => import("@/routes/guide/SizingGuidePage").then((m) => ({ default: m.SizingGuidePage })));

const RenderRoute = lazy(() => import("@/three/RenderRoute").then((m) => ({ default: m.RenderRoute })));

const AdminApp = lazy(() => import("@/routes/admin/AdminApp").then((m) => ({ default: m.AdminApp })));

export function App() {
  const location = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [location.pathname]);
  if (location.pathname === "/admin" || location.pathname.startsWith("/admin/"))
    return (
      <Suspense fallback={null}>
        <AdminApp />
      </Suspense>
    );
  if (location.pathname === "/__render")
    return (
      <Suspense fallback={null}>
        <RenderRoute />
      </Suspense>
    );
  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Header />
      <main className="main" id="main" tabIndex={-1}>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={location.pathname}
            className="route-wrap"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.32, ease: [0.22, 1, 0.36, 1] } }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
          >
            <Suspense fallback={null}>
              <Routes location={location}>
                <Route path="/" element={<HomePage />} />
                <Route path="/c/:slug" element={<CategoryPage />} />
                <Route path="/collections" element={<CollectionsPage />} />
                <Route path="/collections/:slug" element={<CollectionPage />} />
                <Route path="/compare" element={<ComparePage />} />
                <Route path="/guide/straps-and-sizing" element={<SizingGuidePage />} />
                <Route path="/search" element={<SearchPage />} />
                <Route path="/p/:slug" element={<ProductPage />} />
                <Route path="/cart" element={<CartPage />} />
                <Route path="/checkout" element={<CheckoutPage />} />
                <Route path="/checkout/confirmation/:number" element={<ConfirmationPage />} />
                <Route path="/signin" element={<AuthPage mode="signin" />} />
                <Route path="/register" element={<AuthPage mode="register" />} />
                <Route path="/account/*" element={<AccountRoutes />} />
                <Route path="/orders/:number" element={<OrderDetailPage />} />
                <Route path="/orders/:number/return" element={<ReturnFlowPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </Suspense>
          </motion.div>
        </AnimatePresence>
      </main>
      <Footer />
      <CompareTray />
      <CartDrawer />
    </div>
  );
}
