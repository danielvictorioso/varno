import { useCompareState, compareStore } from "@/features/catalog/compareStore";

export type Comparable = { slug: string; name: string; kind: string; image: { url: string; alt: string } | null };

/** A quiet checkbox-style toggle. The fourth add is refused by the store and the tray says why. */
export function CompareToggle({ product, className }: { product: Comparable; className?: string }) {
  const { items } = useCompareState();
  const on = items.some((i) => i.slug === product.slug);
  return (
    <button
      type="button"
      className={`cmp-toggle${on ? " cmp-toggle--on" : ""}${className ? ` ${className}` : ""}`}
      aria-pressed={on}
      aria-label={`Compare ${product.name}`}
      onClick={() => {
        if (on) compareStore.remove(product.slug);
        else compareStore.add({ slug: product.slug, name: product.name, kind: product.kind, image: product.image ? { url: product.image.url, alt: product.image.alt } : null });
      }}
    >
      <span className="cmp-toggle__box" aria-hidden="true">
        {on ? (
          <svg width="14" height="14" viewBox="0 0 14 14" focusable="false">
            <path d="M2.5 7.5 5.5 10.5 11.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : null}
      </span>
      <span>Compare</span>
    </button>
  );
}
