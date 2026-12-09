import { useParams } from "react-router";
import { useCategories } from "@/api/hooks";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { NotFoundPage } from "@/routes/NotFoundPage";
import { ProductListing } from "@/routes/category/ProductListing";

export function CategoryPage() {
  const { slug = "" } = useParams();
  const categories = useCategories();
  const category = categories.data?.find((c) => c.slug === slug);
  useDocumentTitle(category?.name);
  if (categories.isSuccess && !category) return <NotFoundPage />;
  return (
    <div className="container page">
      <h1 className="page__title">{category?.name ?? " "}</h1>
      <ProductListing category={slug} />
    </div>
  );
}
