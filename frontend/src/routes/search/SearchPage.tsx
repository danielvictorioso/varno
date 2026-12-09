import { useSearchParams } from "react-router";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { listingTitle, parseListing } from "@/lib/listingParams";
import { Listing } from "@/routes/search/Listing";

export function SearchPage() {
  const [sp] = useSearchParams();
  const q = parseListing(sp).q;
  useDocumentTitle(q ? `Results for “${q}”` : "All products");
  return <Listing title={(f) => listingTitle(f)} />;
}
