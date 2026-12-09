import { useParams } from "react-router";
import { useCategories } from "@/api/hooks";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { NotFoundPage } from "@/routes/NotFoundPage";
import { Listing } from "@/routes/search/Listing";

export function CategoryPage() {
  const { slug = "" } = useParams();
  const categories = useCategories();
  const category = categories.data?.find((c) => c.slug === slug);
  useDocumentTitle(category?.name);
  if (categories.isSuccess && !category) return <NotFoundPage />;
  return <Listing key={slug} lockedCategory={slug} title={() => category?.name ?? " "} />;
}
