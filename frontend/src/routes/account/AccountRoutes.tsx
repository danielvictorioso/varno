import { Navigate, Route, Routes } from "react-router";
import { AccountLayout } from "@/features/account/AccountLayout";
import { SectionHead } from "@/features/account/parts";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { AccountPage } from "@/routes/account/AccountPage";
import { AddressesPage } from "@/routes/account/AddressesPage";
import { ConfirmEmailPage } from "@/routes/account/ConfirmEmailPage";
import { PreferencesPage } from "@/routes/account/PreferencesPage";
import { SecurityPage } from "@/routes/account/SecurityPage";

/** Stand-in until the returns and wishlist pages land in this release (FE-3.4). */
function ComingSoon({ title }: { title: string }) {
  useDocumentTitle(title);
  return (
    <>
      <SectionHead title={title} />
      <div className="state">
        <h3>Coming in this release</h3>
        <p>This page is on its way. Your {title.toLowerCase()} will appear here.</p>
      </div>
    </>
  );
}

/** Everything under /account. `/account/orders` is matched earlier in App and stays its own page. */
export function AccountRoutes() {
  return (
    <Routes>
      <Route path="confirm-email" element={<ConfirmEmailPage />} />
      <Route element={<AccountLayout />}>
        <Route index element={<AccountPage />} />
        <Route path="addresses" element={<AddressesPage />} />
        <Route path="preferences" element={<PreferencesPage />} />
        <Route path="security" element={<SecurityPage />} />
        <Route path="returns" element={<ComingSoon title="Returns" />} />
        <Route path="wishlist" element={<ComingSoon title="Wishlist" />} />
        <Route path="*" element={<Navigate to="/account" replace />} />
      </Route>
    </Routes>
  );
}
