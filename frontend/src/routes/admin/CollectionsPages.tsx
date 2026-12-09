import { useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useAdminCollection, useAdminCollections, useDeleteCollection, useProductIndex, useSaveCollection, type AdminCollection, type CollectionInput } from "@/api/adminCare";
import { isApiError } from "@/api/errors";
import { GuardedLink, useReportDirty } from "@/components/admin/guard";
import { ConfirmDialog, EmptyState, ErrorState, PageHead, RowSkeleton, StatusTag, scrollRegion } from "@/components/admin/parts";
import { ProductPicker } from "@/components/admin/ProductPicker";
import { SaveBar } from "@/components/admin/SaveBar";
import { Button } from "@/components/primitives/Button";
import { Input, Select, Textarea } from "@/components/primitives/Field";
import { Skeleton } from "@/components/primitives/Skeleton";
import { useToast } from "@/components/primitives/Toast";
import { formatDate } from "@/lib/format";
import { useDocumentTitle } from "@/lib/useDocumentTitle";

/* ---------- List ---------- */

export function CollectionsPage() {
  useDocumentTitle("Admin collections");
  const list = useAdminCollections();
  const rows = [...(list.data ?? [])].sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title));
  return (
    <>
      <PageHead title="Collections" lede="Curated groups of products with a story, shown on the storefront.">
        <Link to="/admin/collections/new" className="btn btn--primary">
          <span className="btn__label">New collection</span>
        </Link>
      </PageHead>
      {list.isPending ? <RowSkeleton rows={5} cols={5} /> : null}
      {list.isError ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : null}
      {list.isSuccess && rows.length === 0 ? (
        <EmptyState
          title="No collections yet"
          body="Group products around a story, like a launch or a season."
          action={
            <Link to="/admin/collections/new" className="btn btn--primary">
              <span className="btn__label">New collection</span>
            </Link>
          }
        />
      ) : null}
      {rows.length > 0 ? (
        <div className="adm-table-wrap adm-table-wrap--sticky" {...scrollRegion("Collections table")}>
          <table className="adm-table adm-table--dense">
            <thead>
              <tr>
                <th scope="col">Title</th>
                <th scope="col">Slug</th>
                <th scope="col">Status</th>
                <th scope="col" className="adm-num">
                  Products
                </th>
                <th scope="col" className="adm-num">
                  Order
                </th>
                <th scope="col">Updated</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id}>
                  <th scope="row" className="adm-cell-strong">
                    <Link to={`/admin/collections/${c.id}`} className="adm-link">
                      <span className="adm-cell-wrap">{c.title}</span>
                    </Link>
                  </th>
                  <td className="adm-muted">{c.slug}</td>
                  <td>
                    <StatusTag status={c.status} />
                  </td>
                  <td className="adm-num tabular">{c.productIds.length}</td>
                  <td className="adm-num tabular">{c.sortOrder}</td>
                  <td className="adm-nowrap">{formatDate(c.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  );
}

/* ---------- Editor ---------- */

type CollectionForm = { title: string; slug: string; dek: string; story: string; heroProductId: string; status: "draft" | "published"; sortOrder: string; productIds: string[] };

function emptyCollection(): CollectionForm {
  return { title: "", slug: "", dek: "", story: "", heroProductId: "", status: "draft", sortOrder: "0", productIds: [] };
}

function formFrom(c: AdminCollection): CollectionForm {
  return { title: c.title, slug: c.slug, dek: c.dek, story: c.story, heroProductId: c.heroProductId ?? "", status: c.status, sortOrder: String(c.sortOrder), productIds: c.productIds };
}

function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function validate(f: CollectionForm): Record<string, string> {
  const e: Record<string, string> = {};
  if (!f.title.trim()) e.title = "Enter a title.";
  if (!f.slug.trim()) e.slug = "Enter a slug.";
  else if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(f.slug.trim())) e.slug = "Use lowercase letters, numbers and hyphens.";
  if (!/^-?\d+$/.test(f.sortOrder.trim())) e.sortOrder = "Enter a whole number.";
  return e;
}

function toInput(f: CollectionForm): CollectionInput {
  return {
    slug: f.slug.trim(),
    title: f.title.trim(),
    dek: f.dek.trim(),
    story: f.story.trim(),
    heroProductId: f.heroProductId || null,
    status: f.status,
    sortOrder: Number.parseInt(f.sortOrder.trim() || "0", 10),
    productIds: f.productIds,
  };
}

function CollectionEditor({ collection }: { collection: AdminCollection | null }) {
  const navigate = useNavigate();
  const toast = useToast();
  const save = useSaveCollection(collection?.id ?? null);
  const del = useDeleteCollection();
  const index = useProductIndex();
  const initial = useMemo(() => (collection ? formFrom(collection) : emptyCollection()), [collection]);
  const [form, setForm] = useState(initial);
  const [base, setBase] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const slugTouched = useRef(collection !== null);
  const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(base), [form, base]);
  useReportDirty(dirty);
  const set = <K extends keyof CollectionForm>(k: K, v: CollectionForm[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => {
      if (!(k in e)) return e;
      return Object.fromEntries(Object.entries(e).filter(([key]) => key !== k));
    });
  };

  const submit = () => {
    const local = validate(form);
    if (Object.keys(local).length > 0) {
      setErrors(local);
      setFormError("Some fields need attention");
      return;
    }
    setErrors({});
    setFormError(null);
    save.mutate(toInput(form), {
      onSuccess: (c) => {
        toast.show(collection ? "Collection saved." : "Collection created.", "success");
        const f = formFrom(c);
        setForm(f);
        setBase(f);
        if (!collection) void navigate(`/admin/collections/${c.id}`, { replace: true });
      },
      onError: (err) => {
        if (isApiError(err) && err.errors.length > 0) {
          const next: Record<string, string> = {};
          for (const key of ["title", "slug", "dek", "story", "heroProductId", "status", "sortOrder", "productIds"]) {
            const m = err.fieldMessage(key);
            if (m) next[key] = m;
          }
          if (err.code === "slug_taken" || err.status === 409) next.slug = err.detail ?? "That slug is already used.";
          setErrors(next);
          setFormError("Some fields need attention");
        } else if (isApiError(err) && err.status === 409) {
          setErrors({ slug: err.detail ?? "That slug is already used." });
          setFormError("Some fields need attention");
        } else {
          setFormError(isApiError(err) ? (err.detail ?? err.title) : "Could not save. Try again.");
        }
      },
    });
  };

  const heroOptions = index.data ?? [];
  const title = collection?.title ?? "New collection";

  return (
    <form
      className="adm-editor"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <nav className="adm-crumb" aria-label="Breadcrumb">
        <GuardedLink to="/admin/collections" className="adm-link">
          Collections
        </GuardedLink>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{title}</span>
      </nav>
      <header className="adm-head">
        <div className="adm-head__text">
          <h1 className="adm-title">{title}</h1>
        </div>
        {collection ? <StatusTag status={form.status} /> : null}
      </header>
      {formError ? (
        <div className="adm-banner" role="alert">
          <div>
            <p className="adm-banner__title">{formError}</p>
          </div>
        </div>
      ) : null}

      <section className="adm-card" aria-labelledby="col-basics">
        <h2 className="adm-h2" id="col-basics">
          Basics
        </h2>
        <div className="adm-grid-2">
          <Input
            label="Title"
            value={form.title}
            maxLength={120}
            error={errors.title}
            onChange={(e) => {
              const title = e.target.value;
              setForm((f) => ({ ...f, title, slug: slugTouched.current ? f.slug : slugify(title) }));
              setErrors((x) => ({ ...x, title: "", ...(slugTouched.current ? {} : { slug: "" }) }));
            }}
          />
          <Input
            label="Slug"
            value={form.slug}
            error={errors.slug}
            hint="Used in the collection URL."
            onChange={(e) => {
              slugTouched.current = true;
              set("slug", e.target.value);
            }}
          />
        </div>
        <Input label="Dek" value={form.dek} error={errors.dek} hint="One line under the title." onChange={(e) => set("dek", e.target.value)} />
        <Textarea label="Story" rows={8} value={form.story} error={errors.story} hint="Separate paragraphs with a blank line." onChange={(e) => set("story", e.target.value)} />
        <div className="adm-grid-3">
          <Select label="Status" value={form.status} error={errors.status} onChange={(e) => set("status", e.target.value as "draft" | "published")}>
            <option value="draft">Draft</option>
            <option value="published">Published</option>
          </Select>
          <Select label="Hero product" value={form.heroProductId} error={errors.heroProductId} hint="Its still is the collection's hero image." onChange={(e) => set("heroProductId", e.target.value)}>
            <option value="">None</option>
            {heroOptions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
          <Input label="Sort order" inputMode="numeric" className="tabular" value={form.sortOrder} error={errors.sortOrder} hint="Lower shows first." onChange={(e) => set("sortOrder", e.target.value)} />
        </div>
      </section>

      <section className="adm-card" aria-labelledby="col-products">
        <div className="adm-card__head">
          <div>
            <h2 className="adm-h2" id="col-products">
              Products
            </h2>
            <p className="adm-card__hint">The order here is the order on the collection page.</p>
          </div>
        </div>
        <ProductPicker value={form.productIds} onChange={(ids) => set("productIds", ids)} listLabel="In this collection" emptyText="No products yet. Add some from the search." />
        {errors.productIds ? (
          <p className="field__error" role="alert">
            {errors.productIds}
          </p>
        ) : null}
      </section>

      <SaveBar
        dirty={dirty}
        busy={save.isPending}
        saved={collection ? "All changes saved" : "Not saved yet"}
        submitLabel={collection ? "Save changes" : "Create collection"}
        alwaysEnabled={!collection}
        onDiscard={collection ? () => { setForm(base); setErrors({}); setFormError(null); } : undefined}
        extra={
          collection ? (
            <Button variant="destructive" onClick={() => setConfirmDelete(true)} disabled={save.isPending}>
              Delete
            </Button>
          ) : null
        }
      />

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete ${collection?.title ?? "collection"}?`}
        body={<p>The collection page disappears from the storefront. The products stay in the catalog. This cannot be undone.</p>}
        confirmLabel="Delete collection"
        cancelLabel="Keep collection"
        destructive
        busy={del.isPending}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => {
          if (!collection) return;
          del.mutate(collection.id, {
            onSuccess: () => {
              setBase(form);
              toast.show("Collection deleted.", "success");
              window.setTimeout(() => void navigate("/admin/collections", { replace: true }), 0);
            },
            onError: (err) => {
              setConfirmDelete(false);
              toast.show(isApiError(err) ? (err.detail ?? err.title) : "Could not delete the collection.", "error");
            },
          });
        }}
      />
    </form>
  );
}

export function CollectionEditorPage() {
  const { id } = useParams();
  const q = useAdminCollection(id);
  useDocumentTitle(id ? "Edit collection" : "New collection");
  if (!id) return <CollectionEditor key="new" collection={null} />;
  if (q.isPending)
    return (
      <div className="adm-load" role="status" aria-label="Loading collection">
        <Skeleton height={32} width="40%" />
        <Skeleton height={320} />
      </div>
    );
  if (q.isError || !q.data) {
    return (
      <>
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        <p className="adm-muted">
          <GuardedLink to="/admin/collections" className="adm-link">
            Back to collections
          </GuardedLink>
        </p>
      </>
    );
  }
  return <CollectionEditor key={q.data.id + q.data.updatedAt} collection={q.data} />;
}
