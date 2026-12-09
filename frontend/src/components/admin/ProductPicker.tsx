import { useId, useMemo, useState } from "react";
import { useProductIndex } from "@/api/adminCare";
import { ErrorState } from "@/components/admin/parts";
import { ReorderControls, moveItem, useDragReorder } from "@/components/admin/reorder";
import { Button } from "@/components/primitives/Button";
import { Skeleton } from "@/components/primitives/Skeleton";
import { ProductImage } from "@/components/product/ProductImage";
import { STATUS_LABEL } from "@/lib/format";

/**
 * Pick products into an ordered list: search and add on one side, the ordered list with drag and
 * Move up / Move down on the other. `value` holds product ids in position order.
 */
export function ProductPicker({
  value,
  onChange,
  max,
  listLabel,
  emptyText,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
  max?: number;
  listLabel: string;
  emptyText: string;
}) {
  const index = useProductIndex();
  const [q, setQ] = useState("");
  const searchId = useId();
  const byId = useMemo(() => new Map((index.data ?? []).map((p) => [p.id, p])), [index.data]);
  const full = max !== undefined && value.length >= max;
  const drag = useDragReorder((from, to) => onChange(moveItem(value, from, to)));

  const results = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const taken = new Set(value);
    return (index.data ?? []).filter((p) => !taken.has(p.id) && (!needle || p.name.toLowerCase().includes(needle) || p.slug.includes(needle))).slice(0, 40);
  }, [index.data, q, value]);

  return (
    <div className="adm-picker">
      <div className="adm-picker__col">
        <div className="field">
          <label className="field__label" htmlFor={searchId}>
            Find a product
          </label>
          <input id={searchId} className="input" type="search" placeholder="Name or slug" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {index.isPending ? (
          <div className="adm-load" role="status" aria-label="Loading products">
            <Skeleton height={44} />
            <Skeleton height={44} />
            <Skeleton height={44} />
          </div>
        ) : null}
        {index.isError ? <ErrorState error={index.error} onRetry={() => void index.refetch()} /> : null}
        {index.isSuccess ? (
          results.length === 0 ? (
            <p className="adm-muted adm-picker__none">{q ? "No product matches." : "Every product is already in the list."}</p>
          ) : (
            <ul className="adm-picker__results" aria-label="Products to add">
              {results.map((p) => (
                <li key={p.id} className="adm-picker__item">
                  <ProductImage className="adm-thumb" src={p.image?.url} alt="" kind={p.kind} width={32} height={40} loading="lazy" />
                  <span className="adm-picker__name">
                    <span className="adm-cell-wrap">{p.name}</span>
                    <span className="adm-sku">{STATUS_LABEL[p.status] ?? p.status}</span>
                  </span>
                  <Button variant="secondary" size="sm" disabled={full} aria-label={`Add ${p.name}`} onClick={() => onChange([...value, p.id])}>
                    Add
                  </Button>
                </li>
              ))}
            </ul>
          )
        ) : null}
        {full ? <p className="adm-muted">The list is full at {max} products. Remove one to add another.</p> : null}
      </div>

      <div className="adm-picker__col">
        <p className="field__label" id={`${searchId}-list`}>
          {listLabel} <span className="tabular adm-muted">({value.length}{max ? ` of ${max}` : ""})</span>
        </p>
        {value.length === 0 ? (
          <p className="adm-muted adm-picker__none">{emptyText}</p>
        ) : (
          <ol className="adm-picker__list" aria-labelledby={`${searchId}-list`}>
            {value.map((id, i) => {
              const p = byId.get(id);
              const name = p?.name ?? (index.isPending ? "Loading" : "Unknown product");
              return (
                <li key={id} className="adm-picker__item adm-picker__item--sel" {...drag.rowProps(i)}>
                  <span className="adm-picker__rank tabular" aria-hidden="true">
                    {i + 1}
                  </span>
                  <ProductImage className="adm-thumb" src={p?.image?.url} alt="" kind={p?.kind} width={32} height={40} loading="lazy" />
                  <span className="adm-picker__name">
                    <span className="adm-cell-wrap">{name}</span>
                  </span>
                  <ReorderControls index={i} count={value.length} label={name} handleProps={drag.handleProps(i)} onMove={(to) => onChange(moveItem(value, i, to))} />
                  <Button variant="quiet" size="sm" aria-label={`Remove ${name}`} onClick={() => onChange(value.filter((x) => x !== id))}>
                    Remove
                  </Button>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}
