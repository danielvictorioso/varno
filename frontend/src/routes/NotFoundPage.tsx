import { Link } from "react-router";
import { useDocumentTitle } from "@/lib/useDocumentTitle";

export function NotFoundPage() {
  useDocumentTitle("Not found");
  return (
    <div className="container page">
      <h1 className="page__title">Page not found</h1>
      <p className="page__lede">The page you wanted isn't here.</p>
      <Link to="/" className="btn btn--primary">
        <span className="btn__label">Back to the shop</span>
      </Link>
    </div>
  );
}
