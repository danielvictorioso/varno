import { ProductRail } from "@/components/catalog/ProductRail";
import { useRecentlyViewed } from "@/features/catalog/recentlyViewed";

/** Hidden while there is nothing to show; the current product is left out. */
export function RecentlyViewedRail({ excludeSlug }: { excludeSlug?: string }) {
  const items = useRecentlyViewed(excludeSlug);
  if (items.length === 0) return null;
  return <ProductRail title="Recently viewed" products={items} />;
}
