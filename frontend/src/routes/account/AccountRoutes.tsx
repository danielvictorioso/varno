import { Navigate, Route, Routes } from "react-router";
import { AccountLayout } from "@/features/account/AccountLayout";
import { AccountPage } from "@/routes/account/AccountPage";
import { AddressesPage } from "@/routes/account/AddressesPage";
import { ConfirmEmailPage } from "@/routes/account/ConfirmEmailPage";
import { PreferencesPage } from "@/routes/account/PreferencesPage";
import { ReturnDetailPage, ReturnsListPage } from "@/routes/account/ReturnsPages";
import { SecurityPage } from "@/routes/account/SecurityPage";
import { WishlistPage } from "@/routes/account/WishlistPage";
import { OrdersListPage } from "@/routes/orders/OrdersPages";

/** Everything under /account, including the orders list. A single order lives at /orders/:number (email links point there). */
export function AccountRoutes() {
  return (
    <Routes>
      <Route path="confirm-email" element={<ConfirmEmailPage />} />
      <Route element={<AccountLayout />}>
        <Route index element={<AccountPage />} />
        <Route path="addresses" element={<AddressesPage />} />
        <Route path="preferences" element={<PreferencesPage />} />
        <Route path="security" element={<SecurityPage />} />
        <Route path="orders" element={<OrdersListPage />} />
        <Route path="returns" element={<ReturnsListPage />} />
        <Route path="returns/:number" element={<ReturnDetailPage />} />
        <Route path="wishlist" element={<WishlistPage />} />
        <Route path="*" element={<Navigate to="/account" replace />} />
      </Route>
    </Routes>
  );
}
