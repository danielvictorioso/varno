import { useId, useState } from "react";
import { Icon } from "@/components/primitives/Icon";
import type { Category, Facets, ListingFilters } from "@/api/types";
import { centsToDollars, dollarsToCents } from "@/lib/listingParams";
import { useDebouncedCallback } from "@/lib/useDebouncedCallback";

export type FilterPatch = Partial<ListingFilters>;

type Props = {
  filters: ListingFilters;
  facets: Facets | undefined;
  categories: Category[];
  lockedCategory?: string;
  onChange: (patch: FilterPatch) => void;
};

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
}

/** Selected values stay listed with a zero count when other filters have emptied them, so they can still be unticked. */
function withSelected<T extends string | number>(items: { value: T; count: number }[], selected: T[]) {
  const have = new Set(items.map((i) => i.value));
  return [...items, ...selected.filter((s) => !have.has(s)).map((value) => ({ value, count: 0 }))];
}

function PriceFilter({ filters, facets, onChange }: Pick<Props, "filters" | "facets" | "onChange">) {
  const [min, setMin] = useState(centsToDollars(filters.priceMin));
  const [max, setMax] = useState(centsToDollars(filters.priceMax));
  const errId = useId();
  const commit = (a: string, b: string) => {
    const x = dollarsToCents(a);
    const y = dollarsToCents(b);
    if ((a.trim() !== "" && x === null) || (b.trim() !== "" && y === null)) return;
    if (x !== null && y !== null && x > y) return;
    if (x === filters.priceMin && y === filters.priceMax) return;
    onChange({ priceMin: x, priceMax: y });
  };
  const { call, flush } = useDebouncedCallback(commit, 400);

  // Follow the URL when it changes from outside this control (chip removed, Clear all).
  const [seen, setSeen] = useState({ lo: filters.priceMin, hi: filters.priceMax });
  if (seen.lo !== filters.priceMin || seen.hi !== filters.priceMax) {
    setSeen({ lo: filters.priceMin, hi: filters.priceMax });
    if (dollarsToCents(min) !== filters.priceMin) setMin(centsToDollars(filters.priceMin));
    if (dollarsToCents(max) !== filters.priceMax) setMax(centsToDollars(filters.priceMax));
  }

  const lo = dollarsToCents(min);
  const hi = dollarsToCents(max);
  const rangeInvalid = lo !== null && hi !== null && lo > hi;
  const minBad = min.trim() !== "" && lo === null;
  const maxBad = max.trim() !== "" && hi === null;
  const message = minBad || maxBad ? "Enter a price in dollars, for example 120." : rangeInvalid ? "The minimum is above the maximum." : null;
  const invalid = message !== null;

  const type = (which: "min" | "max", value: string) => {
    const a = which === "min" ? value : min;
    const b = which === "max" ? value : max;
    if (which === "min") setMin(value);
    else setMax(value);
    call(a, b);
  };
  const range = facets?.priceRange;
  const hasRange = !!range && range.max > 0;
  return (
    <div className="pricefilter">
      <div className="pricefilter__row">
        <label className="pricefilter__field">
          <span className="pricefilter__label">Min</span>
          <span className="pricefilter__box">
            <span aria-hidden="true">$</span>
            <input
              className="pricefilter__input tabular"
              inputMode="decimal"
              autoComplete="off"
              value={min}
              placeholder={hasRange ? centsToDollars(range.min) : "0"}
              aria-invalid={rangeInvalid || minBad || undefined}
              aria-describedby={invalid ? errId : undefined}
              onChange={(e) => type("min", e.target.value)}
              onBlur={() => flush(min, max)}
              onKeyDown={(e) => e.key === "Enter" && flush(min, max)}
            />
          </span>
        </label>
        <span className="pricefilter__dash" aria-hidden="true">
          to
        </span>
        <label className="pricefilter__field">
          <span className="pricefilter__label">Max</span>
          <span className="pricefilter__box">
            <span aria-hidden="true">$</span>
            <input
              className="pricefilter__input tabular"
              inputMode="decimal"
              autoComplete="off"
              value={max}
              placeholder={hasRange ? centsToDollars(range.max) : "0"}
              aria-invalid={rangeInvalid || maxBad || undefined}
              aria-describedby={invalid ? errId : undefined}
              onChange={(e) => type("max", e.target.value)}
              onBlur={() => flush(min, max)}
              onKeyDown={(e) => e.key === "Enter" && flush(min, max)}
            />
          </span>
        </label>
      </div>
      {invalid ? (
        <p className="field__error" id={errId} role="alert">
          <Icon name="alert" size={16} />
          <span>{message}</span>
        </p>
      ) : null}
    </div>
  );
}

export function FilterControls({ filters, facets, categories, lockedCategory, onChange }: Props) {
  const materials = withSelected(facets?.materials ?? [], filters.material);
  const sizes = withSelected(facets?.caseSizes ?? [], filters.caseSize);
  const catName = useId();
  const stockId = useId();
  return (
    <div className="filters">
      {lockedCategory ? null : (
        <fieldset className="filters__group">
          <legend>Category</legend>
          <label className="filters__row">
            <input type="radio" name={catName} checked={filters.category === ""} onChange={() => onChange({ category: "" })} />
            <span>All</span>
          </label>
          {categories.map((c) => (
            <label key={c.id} className="filters__row">
              <input type="radio" name={catName} checked={filters.category === c.slug} onChange={() => onChange({ category: c.slug })} />
              <span>{c.name}</span>
            </label>
          ))}
        </fieldset>
      )}
      <fieldset className="filters__group">
        <legend>Price</legend>
        <PriceFilter filters={filters} facets={facets} onChange={onChange} />
      </fieldset>
      {materials.length > 0 ? (
        <fieldset className="filters__group">
          <legend>Material</legend>
          {materials.map((m) => (
            <label key={m.value} className="filters__row">
              <input type="checkbox" checked={filters.material.includes(m.value)} onChange={() => onChange({ material: toggle(filters.material, m.value) })} />
              <span>{m.value}</span>
              <span className="filters__count tabular">{m.count}</span>
            </label>
          ))}
        </fieldset>
      ) : null}
      {sizes.length > 0 ? (
        <fieldset className="filters__group">
          <legend>Case size</legend>
          <div className="filters__chips">
            {sizes.map((s) => {
              const on = filters.caseSize.includes(s.value);
              return (
                <button
                  key={s.value}
                  type="button"
                  aria-pressed={on}
                  className={`chip filters__chip${on ? " chip--on" : ""}`}
                  onClick={() => onChange({ caseSize: toggle(filters.caseSize, s.value) })}
                >
                  <span className="tabular">{s.value} mm</span>
                  <span className="filters__chipcount tabular">{s.count}</span>
                </button>
              );
            })}
          </div>
        </fieldset>
      ) : null}
      <div className="filters__group filters__switchrow">
        <span id={stockId}>In stock</span>
        <button
          type="button"
          role="switch"
          aria-checked={filters.inStock}
          aria-labelledby={stockId}
          className="switch"
          onClick={() => onChange({ inStock: !filters.inStock })}
        >
          <span className="switch__thumb" />
        </button>
      </div>
    </div>
  );
}
