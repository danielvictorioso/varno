import { Icon } from "@/components/primitives/Icon";
import type { FilterChip } from "@/lib/listingParams";

export function FilterChips({ chips, onRemove, onClear }: { chips: FilterChip[]; onRemove: (chip: FilterChip) => void; onClear: () => void }) {
  if (chips.length === 0) return null;
  return (
    <ul className="fchips" aria-label="Active filters">
      {chips.map((c) => (
        <li key={c.key}>
          <button type="button" className="fchip" aria-label={`Remove filter: ${c.label}`} onClick={() => onRemove(c)}>
            <span>{c.label}</span>
            <Icon name="close" size={16} />
          </button>
        </li>
      ))}
      <li>
        <button type="button" className="fchips__clear" onClick={onClear}>
          Clear all
        </button>
      </li>
    </ul>
  );
}
