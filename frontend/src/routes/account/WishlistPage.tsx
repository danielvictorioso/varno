import { Link } from "react-router";
import { Button } from "@/components/primitives/Button";
import { ProductCardSkeleton, ProductCardView, ProductGrid } from "@/components/product/ProductCard";
import { useToggleWishlist, useWishlist } from "@/features/care/api";
import { SectionHead } from "@/features/account/parts";
import { useDocumentTitle } from "@/lib/useDocumentTitle";

export function WishlistPage() {
  useDocumentTitle("Wishlist");
  const q = useWishlist();
  const toggle = useToggleWishlist();
  const items = q.data ?? [];
  return (
    <>
      <SectionHead title="Wishlist" />
      {q.isPending ? (
        <div aria-busy="true">
          <ProductGrid>
            {[0, 1, 2].map((i) => (
              <ProductCardSkeleton key={i} />
            ))}
          </ProductGrid>
        </div>
      ) : q.isError ? (
        <div className="state" role="alert">
          <p>{q.error.message}</p>
          <Button variant="secondary" onClick={() => void q.refetch()}>
            Try again
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="state">
          <h3>Nothing saved yet</h3>
          <p>Tap the heart on any piece to keep it here.</p>
          <Link to="/c/watches" className="btn btn--primary">
            <span className="btn__label">Shop watches</span>
          </Link>
        </div>
      ) : (
        <ProductGrid fill={items.length}>
          {items.map((p, i) => (
            <ProductCardView
              key={p.id}
              product={p}
              index={i}
              heart={false}
              footer={
                <Button variant="quiet" size="sm" className="wish__remove" aria-label={`Remove ${p.name} from wishlist`} onClick={() => toggle.mutate({ productId: p.id, save: false })}>
                  Remove
                </Button>
              }
            />
          ))}
        </ProductGrid>
      )}
    </>
  );
}
