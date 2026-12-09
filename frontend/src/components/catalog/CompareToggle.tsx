import { useCompareState, compareStore } from "@/features/catalog/compareStore";
import { Icon } from "@/components/primitives/Icon";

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
        {on ? <Icon name="check" size={16} /> : null}
      </span>
      <span>Compare</span>
    </button>
  );
}
