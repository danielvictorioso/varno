import { humanizeFieldPath } from "@/routes/admin/fieldLabels";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { adminKeys, isConcurrentEdit, useAdminProduct, useCreateProduct, useSaveProduct, type ProductStatus, type VersionedProduct } from "@/api/admin";
import { useCategories } from "@/api/hooks";
import { isApiError } from "@/api/errors";
import { GuardedLink, useReportDirty } from "@/components/admin/guard";
import { ErrorState, StatusTag } from "@/components/admin/parts";
import { Button } from "@/components/primitives/Button";
import { Dialog } from "@/components/primitives/Overlay";
import { Icon } from "@/components/primitives/Icon";
import { Input, Select } from "@/components/primitives/Field";
import { Skeleton } from "@/components/primitives/Skeleton";
import { useToast } from "@/components/primitives/Toast";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { ModelSection, Section, SpecsSection, TextArea, VariantsSection } from "@/routes/admin/EditorSections";
import { MediaSection } from "@/routes/admin/MediaSection";
import {
  emptyForm,
  fieldError,
  formFromProduct,
  indexServerErrors,
  snapshot,
  toInput,
  type FieldErrors,
  type ProductForm,
} from "@/routes/admin/productForm";

const STATUS_OPTIONS: { value: ProductStatus; label: string }[] = [
  { value: "draft", label: "Draft (hidden from the shop)" },
  { value: "active", label: "Active (visible)" },
  { value: "archived", label: "Archived (hidden)" },
];

function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

type EditorProps = {
  id: string | null;
  initial: ProductForm;
  initialEtag: string | null;
  title: string;
  reload: () => Promise<VersionedProduct | null>;
};

function Banner({ errors, extra }: { errors: FieldErrors; extra?: string }) {
  const entries = Object.entries(errors);
  if (entries.length === 0 && !extra) return null;
  return (
    <div className="adm-banner" role="alert">
      <Icon name="alert" size={20} />
      <div>
        <p className="adm-banner__title">{extra ?? "Some fields need attention"}</p>
        {entries.length > 0 ? (
          <ul className="adm-banner__list">
            {entries.slice(0, 6).map(([field, msg]) => (
              <li key={field}>
                <span className="adm-banner__field">{humanizeFieldPath(field)}:</span> {msg}
              </li>
            ))}
            {entries.length > 6 ? <li>and {entries.length - 6} more</li> : null}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

function EditorForm({ id, initial, initialEtag, title, reload }: EditorProps) {
  const navigate = useNavigate();
  const toast = useToast();
  const categories = useCategories();
  const create = useCreateProduct();
  const save = useSaveProduct(id ?? "");
  const [form, setForm] = useState<ProductForm>(initial);
  const [base, setBase] = useState<ProductForm>(initial);
  const baseline = useMemo(() => snapshot(base), [base]);
  const [etag, setEtag] = useState(initialEtag);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | undefined>();
  const [conflict, setConflict] = useState(false);
  const slugTouched = useRef(id !== null);

  const dirty = useMemo(() => snapshot(form) !== baseline, [form, baseline]);
  useReportDirty(dirty);
  const busy = create.isPending || save.isPending;

  const clear = useCallback((...fields: string[]) => {
    const drop = new Set(fields.map((f) => f.toLowerCase()));
    setErrors((e) => {
      const kept = Object.entries(e).filter(([k]) => !drop.has(k.toLowerCase()));
      return kept.length === Object.keys(e).length ? e : Object.fromEntries(kept);
    });
  }, []);

  const adopt = (v: VersionedProduct) => {
    const f = formFromProduct(v.product);
    setForm(f);
    setBase(f);
    setEtag(v.etag);
    setErrors({});
    setFormError(undefined);
  };

  const submit = () => {
    const { input, errors: local } = toInput(form);
    if (!input) {
      setErrors(local);
      setFormError("Some fields need attention");
      return;
    }
    setErrors({});
    setFormError(undefined);
    const onError = (err: unknown) => {
      if (isConcurrentEdit(err)) {
        setConflict(true);
        return;
      }
      if (isApiError(err)) {
        setErrors(indexServerErrors(err.errors));
        setFormError(err.errors.length > 0 ? "Some fields need attention" : err.detail ?? err.title);
        toast.show(err.errors.length > 0 ? "Fix the highlighted fields and save again." : (err.detail ?? err.title), "error");
        return;
      }
      toast.show("Could not save. Try again.", "error");
    };
    if (id === null) {
      create.mutate(input, {
        onSuccess: (v) => {
          toast.show("Product created.", "success");
          void navigate(`/admin/products/${v.product.id}`, { replace: true });
        },
        onError,
      });
    } else {
      save.mutate(
        { input, etag },
        {
          onSuccess: (v) => {
            adopt(v);
            toast.show("Saved.", "success");
          },
          onError,
        },
      );
    }
  };

  const loadLatest = async () => {
    const latest = await reload();
    setConflict(false);
    if (latest) {
      adopt(latest);
      toast.show("Loaded the latest version.", "info");
    }
  };

  /** Keeps the form and takes the current version tag, so the next save knowingly replaces the other edit. */
  const keepEditing = async () => {
    setConflict(false);
    const latest = await reload();
    if (latest) setEtag(latest.etag);
  };

  const set = <K extends keyof ProductForm>(key: K, value: ProductForm[K]) => setForm((f) => ({ ...f, [key]: value }));
  const cats = categories.data ?? [];
  const sectionProps = { form, setForm, errors, clear };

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
        <GuardedLink to="/admin/products" className="adm-link">
          Products
        </GuardedLink>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{title}</span>
      </nav>
      <header className="adm-head">
        <div className="adm-head__text">
          <h1 className="adm-title">{title}</h1>
        </div>
        {id !== null ? <StatusTag status={form.status} /> : null}
      </header>
      <Banner errors={errors} extra={formError && Object.keys(errors).length === 0 ? formError : undefined} />

      <Section id="sec-basics" title="Basics">
        <div className="adm-grid-2">
          <Input
            label="Name"
            value={form.name}
            error={fieldError(errors, "name")}
            maxLength={120}
            onChange={(e) => {
              const name = e.target.value;
              setForm((f) => ({ ...f, name, slug: slugTouched.current ? f.slug : slugify(name) }));
              clear("name", "slug");
            }}
          />
          <Input
            label="Slug"
            value={form.slug}
            error={fieldError(errors, "slug")}
            hint="Used in the product URL."
            onChange={(e) => {
              slugTouched.current = true;
              set("slug", e.target.value);
              clear("slug");
            }}
          />
        </div>
        <Input label="Tagline" value={form.tagline} error={fieldError(errors, "tagline")} onChange={(e) => set("tagline", e.target.value)} />
        <TextArea label="Description" value={form.description} error={fieldError(errors, "description")} onChange={(v) => set("description", v)} />
        <div className="adm-grid-3">
          <Select label="Category" value={form.categoryId} error={fieldError(errors, "categoryId")} onChange={(e) => { set("categoryId", e.target.value); clear("categoryId"); }}>
            <option value="" disabled>
              Choose a category
            </option>
            {cats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Input label="Kind" value={form.kind} error={fieldError(errors, "kind")} hint="For example watch, strap, case" onChange={(e) => { set("kind", e.target.value); clear("kind"); }} />
          <Select label="Status" value={form.status} onChange={(e) => set("status", e.target.value as ProductStatus)}>
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </div>
        <div className="adm-grid-3">
          <Input label="Featured rank" inputMode="numeric" value={form.featuredRank} error={fieldError(errors, "featuredRank")} hint="Lower shows first. Leave empty for none." className="tabular" onChange={(e) => { set("featuredRank", e.target.value); clear("featuredRank"); }} />
        </div>
      </Section>

      <MediaSection {...sectionProps} />
      <VariantsSection {...sectionProps} />
      <SpecsSection {...sectionProps} />
      <ModelSection {...sectionProps} />

      <div className="adm-savebar" role="region" aria-label="Save changes">
        <p className={`adm-savebar__state${dirty ? " adm-savebar__state--dirty" : ""}`} role="status">
          <span className="adm-savebar__dot" aria-hidden="true" />
          {dirty ? "Unsaved changes" : id === null ? "Not saved yet" : "All changes saved"}
        </p>
        <div className="adm-savebar__actions">
          {id !== null && dirty ? (
            <Button variant="quiet" disabled={busy} onClick={() => { setForm(base); setErrors({}); setFormError(undefined); }}>
              Discard
            </Button>
          ) : null}
          <Button type="submit" variant="primary" loading={busy} disabled={id !== null && !dirty}>
            {id === null ? "Create product" : "Save changes"}
          </Button>
        </div>
      </div>

      <Dialog open={conflict} onClose={() => void keepEditing()} label="Someone saved this product">
        <div className="adm-dialog">
          <h2 className="adm-dialog__title">Someone saved this product while you were editing</h2>
          <div className="adm-dialog__body">
            <p>Load the latest version to see their changes. Your edits on this page are lost.</p>
            <p>Or keep editing. Your form stays as it is, and saving it will replace their changes.</p>
          </div>
          <div className="adm-dialog__actions">
            <Button variant="secondary" onClick={() => void keepEditing()} data-autofocus>
              Keep editing
            </Button>
            <Button variant="primary" onClick={() => void loadLatest()}>
              Load latest
            </Button>
          </div>
        </div>
      </Dialog>
    </form>
  );
}

function EditorSkeleton() {
  return (
    <div className="adm-load" role="status" aria-label="Loading product">
      <Skeleton height={32} width="40%" />
      <Skeleton height={220} />
      <Skeleton height={320} />
    </div>
  );
}

export function ProductEditorPage() {
  const { id } = useParams();
  const query = useAdminProduct(id);
  const categories = useCategories();
  const qc = useQueryClient();
  useDocumentTitle(id ? "Edit product" : "New product");
  const loaded = query.data;
  const initial = useMemo(() => (loaded ? formFromProduct(loaded.product) : null), [loaded]);

  const reload = useCallback(async (): Promise<VersionedProduct | null> => {
    if (!id) return null;
    try {
      const r = await query.refetch();
      return r.data ?? null;
    } catch {
      return null;
    }
  }, [id, query]);

  if (!id) {
    if (categories.isPending) return <EditorSkeleton />;
    const first = categories.data?.[0]?.id ?? "";
    return <EditorForm key="new" id={null} initial={emptyForm(first)} initialEtag={null} title="New product" reload={reload} />;
  }
  if (query.isPending) return <EditorSkeleton />;
  if (query.isError || !query.data) {
    return (
      <>
        <ErrorState error={query.error} onRetry={() => void qc.invalidateQueries({ queryKey: adminKeys.product(id) })} />
        <p className="adm-muted">
          <GuardedLink to="/admin/products" className="adm-link">
            Back to products
          </GuardedLink>
        </p>
      </>
    );
  }
  const v = query.data;
  return <EditorForm key={id} id={id} initial={initial ?? formFromProduct(v.product)} initialEtag={v.etag} title={v.product.name} reload={reload} />;
}
