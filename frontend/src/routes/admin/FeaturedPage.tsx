import { useMemo, useState } from "react";
import { MAX_FEATURED, useFeatured, useSaveFeatured } from "@/api/adminCare";
import { isApiError } from "@/api/errors";
import { useReportDirty } from "@/components/admin/guard";
import { ErrorState, PageHead } from "@/components/admin/parts";
import { ProductPicker } from "@/components/admin/ProductPicker";
import { SaveBar } from "@/components/admin/SaveBar";
import { Skeleton } from "@/components/primitives/Skeleton";
import { useToast } from "@/components/primitives/Toast";
import { useDocumentTitle } from "@/lib/useDocumentTitle";

function FeaturedForm({ initial }: { initial: string[] }) {
  const save = useSaveFeatured();
  const toast = useToast();
  const [base, setBase] = useState(initial);
  const [ids, setIds] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const dirty = useMemo(() => ids.join() !== base.join(), [ids, base]);
  useReportDirty(dirty);

  return (
    <form
      className="adm-editor"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        save.mutate(ids, {
          onSuccess: () => {
            setBase(ids);
            toast.show("Featured order saved.", "success");
          },
          onError: (err) => setError(isApiError(err) ? (err.fieldMessage("productIds") ?? err.detail ?? err.title) : "Could not save. Try again."),
        });
      }}
    >
      <section className="adm-card" aria-labelledby="feat-h">
        <div className="adm-card__head">
          <div>
            <h2 className="adm-h2" id="feat-h">
              Featured on the storefront
            </h2>
            <p className="adm-card__hint">Up to {MAX_FEATURED} products, shown first on the home page and in the featured sort. Top of the list comes first.</p>
          </div>
        </div>
        <ProductPicker value={ids} onChange={(next) => { setIds(next); setError(null); }} max={MAX_FEATURED} listLabel="Featured order" emptyText="Nothing is featured. The storefront falls back to newest products." />
        {error ? (
          <p className="field__error" role="alert">
            {error}
          </p>
        ) : null}
      </section>
      <SaveBar dirty={dirty} busy={save.isPending} saved="Order saved" onDiscard={() => setIds(base)} />
    </form>
  );
}

export function FeaturedPage() {
  useDocumentTitle("Featured products");
  const featured = useFeatured();
  return (
    <>
      <PageHead title="Featured" lede="Choose and order the products the storefront leads with." />
      {featured.error ? <ErrorState error={featured.error} onRetry={featured.refetch} /> : null}
      {!featured.error && featured.isPending ? (
        <div className="adm-load" role="status" aria-label="Loading featured products">
          <Skeleton height={44} />
          <Skeleton height={44} />
          <Skeleton height={44} />
        </div>
      ) : null}
      {featured.ids ? <FeaturedForm initial={featured.ids} /> : null}
    </>
  );
}
