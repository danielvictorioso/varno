import { ProductImage } from "@/components/product/ProductImage";
import { lazy, Suspense, useId, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { StatusTag } from "@/components/admin/parts";
import { Button } from "@/components/primitives/Button";
import { Icon } from "@/components/primitives/Icon";
import { Input, Select } from "@/components/primitives/Field";
import { SweepLoader } from "@/components/primitives/SweepLoader";
import {
  MODEL_FIELDS,
  MODEL_TYPES,
  OPTION_KEYS,
  buildModel,
  emptyVariant,
  fieldError,
  newKey,
  type FieldErrors,
  type ImageForm,
  type ModelType,
  type ProductForm,
  type SpecForm,
  type VariantForm,
} from "@/routes/admin/productForm";
import type { VariantOptions } from "@/api/types";

const ModelPreview = lazy(() => import("@/components/admin/ModelPreview"));

export type SectionProps = {
  form: ProductForm;
  setForm: Dispatch<SetStateAction<ProductForm>>;
  errors: FieldErrors;
  /** Clears the error shown for one field once the user edits it. */
  clear: (...fields: string[]) => void;
};

export function Section({ id, title, hint, action, children }: { id: string; title: string; hint?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="adm-card" aria-labelledby={id}>
      <div className="adm-card__head">
        <div>
          <h2 className="adm-h2" id={id}>
            {title}
          </h2>
          {hint ? <p className="adm-card__hint">{hint}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function TextArea({ label, error, value, onChange, rows = 5 }: { label: string; error?: string; value: string; onChange: (v: string) => void; rows?: number }) {
  const id = useId();
  return (
    <div className={`field${error ? " field--error" : ""}`}>
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <textarea id={id} className="input adm-textarea" rows={rows} value={value} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-e` : undefined} onChange={(e) => onChange(e.target.value)} />
      {error ? (
        <p className="field__error" id={`${id}-e`}>
          <Icon name="alert" size={16} />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}

function update<T extends { key: string }>(list: T[], key: string, patch: Partial<T>): T[] {
  return list.map((x) => (x.key === key ? { ...x, ...patch } : x));
}

/* ---------- Media ---------- */

export function MediaSection({ form, setForm, errors, clear }: SectionProps) {
  const skus = form.variants.map((v) => v.sku.trim()).filter(Boolean);
  const patch = (key: string, p: Partial<ImageForm>) => setForm((f) => ({ ...f, images: update(f.images, key, p) }));
  return (
    <Section
      id="sec-media"
      title="Media"
      hint="Image URLs from the renders folder or a CDN. Tie an image to a variant by its SKU."
      action={
        <Button variant="secondary" size="sm" onClick={() => setForm((f) => ({ ...f, images: [...f.images, { key: newKey(), url: "", alt: "", variantSku: "" }] }))}>
          Add image
        </Button>
      }
    >
      {form.images.length === 0 ? <p className="adm-muted">No images yet. The storefront shows a placeholder until you add one.</p> : null}
      <ul className="adm-rows">
        {form.images.map((im, i) => (
          <li className="adm-row" key={im.key}>
            <div className="adm-row__grid adm-row__grid--media">
              <Input label="Image URL" value={im.url} error={fieldError(errors, `images[${i}].url`)} placeholder="/renders/example.webp" onChange={(e) => { patch(im.key, { url: e.target.value }); clear(`images[${i}].url`); }} />
              <Input label="Alt text" value={im.alt} error={fieldError(errors, `images[${i}].alt`)} onChange={(e) => { patch(im.key, { alt: e.target.value }); clear(`images[${i}].alt`); }} />
              <Select label="Variant" value={im.variantSku} error={fieldError(errors, `images[${i}].variantSku`)} onChange={(e) => patch(im.key, { variantSku: e.target.value })}>
                <option value="">All variants</option>
                {skus.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </div>
            <div className="adm-row__side">
              {im.url ? <ProductImage className="adm-thumb adm-thumb--lg" src={im.url} alt="" width={48} height={60} /> : null}
              <Button variant="destructive" size="sm" aria-label={`Remove image ${i + 1}`} onClick={() => setForm((f) => ({ ...f, images: f.images.filter((x) => x.key !== im.key) }))}>
                Remove
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/* ---------- Variants ---------- */

function VariantCard({ v, i, errors, clear, patch, onRemove }: { v: VariantForm; i: number; errors: FieldErrors; clear: SectionProps["clear"]; patch: (p: Partial<VariantForm>) => void; onRemove: () => void }) {
  const f = (n: string) => `variants[${i}].${n}`;
  return (
    <li className={`adm-variant${v.isActive ? "" : " adm-variant--off"}`}>
      <fieldset className="adm-fieldset">
        <legend className="adm-fieldlegend">
          <span>Variant {i + 1}</span>
          {!v.isActive ? <StatusTag status="archived" /> : null}
          {v.saved ? null : <span className="adm-muted">New</span>}
        </legend>
        <div className="adm-row__grid adm-row__grid--variant">
          <Input
            label="SKU"
            value={v.sku}
            readOnly={v.saved}
            hint={v.saved ? "SKU identifies a saved variant and cannot change." : undefined}
            error={fieldError(errors, f("sku"))}
            onChange={(e) => { patch({ sku: e.target.value }); clear(f("sku")); }}
          />
          <Input label="Name" value={v.name} error={fieldError(errors, f("name"))} onChange={(e) => { patch({ name: e.target.value }); clear(f("name")); }} />
          <Input label="Price (USD)" inputMode="decimal" value={v.price} error={fieldError(errors, f("priceCents"))} className="tabular" onChange={(e) => { patch({ price: e.target.value }); clear(f("priceCents")); }} />
          <Input label="Compare at (USD)" inputMode="decimal" value={v.compareAt} error={fieldError(errors, f("compareAtCents"))} className="tabular" onChange={(e) => { patch({ compareAt: e.target.value }); clear(f("compareAtCents")); }} />
          <Input
            label="Stock on hand"
            inputMode="numeric"
            value={v.stockOnHand}
            hint={v.stockReserved > 0 ? `${v.stockReserved} reserved by open orders` : undefined}
            error={fieldError(errors, f("stockOnHand"))}
            className="tabular"
            onChange={(e) => { patch({ stockOnHand: e.target.value }); clear(f("stockOnHand")); }}
          />
        </div>
        <div className="adm-row__grid adm-row__grid--options">
          {OPTION_KEYS.map((k) => (
            <Input key={k} label={k.charAt(0).toUpperCase() + k.slice(1)} value={v.options[k]} onChange={(e) => patch({ options: { ...v.options, [k]: e.target.value } })} />
          ))}
        </div>
        <div className="adm-row__foot">
          <Button variant={v.isActive ? "destructive" : "secondary"} size="sm" onClick={onRemove}>
            {v.isActive ? (v.saved ? "Mark inactive" : "Remove") : "Restore"}
          </Button>
        </div>
      </fieldset>
    </li>
  );
}

export function VariantsSection({ form, setForm, errors, clear }: SectionProps) {
  const patch = (key: string, p: Partial<VariantForm>) => setForm((f) => ({ ...f, variants: update(f.variants, key, p) }));
  const remove = (v: VariantForm) => {
    clear("variants");
    if (!v.saved) setForm((f) => ({ ...f, variants: f.variants.filter((x) => x.key !== v.key) }));
    else patch(v.key, { isActive: !v.isActive });
  };
  return (
    <Section
      id="sec-variants"
      title="Variants"
      hint="Removing a saved variant marks it inactive. It is never deleted, so past orders keep their SKU."
      action={
        <Button variant="secondary" size="sm" onClick={() => { clear("variants"); setForm((f) => ({ ...f, variants: [...f.variants, emptyVariant()] })); }}>
          Add variant
        </Button>
      }
    >
      {fieldError(errors, "variants") ? (
        <p className="field__error" role="alert">
          <Icon name="alert" size={16} />
          <span>{fieldError(errors, "variants")}</span>
        </p>
      ) : null}
      <ul className="adm-rows">
        {form.variants.map((v, i) => (
          <VariantCard key={v.key} v={v} i={i} errors={errors} clear={clear} patch={(p) => patch(v.key, p)} onRemove={() => remove(v)} />
        ))}
      </ul>
    </Section>
  );
}

/* ---------- Specs ---------- */

export function SpecsSection({ form, setForm, errors, clear }: SectionProps) {
  const patch = (key: string, p: Partial<SpecForm>) => setForm((f) => ({ ...f, specs: update(f.specs, key, p) }));
  return (
    <Section
      id="sec-specs"
      title="Specs"
      hint="Shown as a definition list on the product page. Numbers stay numbers."
      action={
        <Button variant="secondary" size="sm" onClick={() => setForm((f) => ({ ...f, specs: [...f.specs, { key: newKey(), k: "", v: "" }] }))}>
          Add spec
        </Button>
      }
    >
      {form.specs.length === 0 ? <p className="adm-muted">No specs yet.</p> : null}
      <ul className="adm-rows">
        {form.specs.map((s, i) => (
          <li className="adm-row" key={s.key}>
            <div className="adm-row__grid adm-row__grid--spec">
              <Input label="Name" value={s.k} error={fieldError(errors, `specs[${i}].k`)} placeholder="material" onChange={(e) => { patch(s.key, { k: e.target.value }); clear(`specs[${i}].k`); }} />
              <Input label="Value" value={s.v} onChange={(e) => patch(s.key, { v: e.target.value })} />
            </div>
            <div className="adm-row__side">
              <Button variant="destructive" size="sm" aria-label={`Remove spec ${s.k || i + 1}`} onClick={() => setForm((f) => ({ ...f, specs: f.specs.filter((x) => x.key !== s.key) }))}>
                Remove
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/* ---------- Model params + live preview ---------- */

export function ModelSection({ form, setForm, errors, clear }: SectionProps) {
  const fields = MODEL_FIELDS[form.modelType];
  const model = useMemo(() => buildModel(form), [form]);
  const [previewSku, setPreviewSku] = useState("");
  const chosen = form.variants.find((v) => v.sku === previewSku) ?? form.variants.find((v) => v.isActive) ?? form.variants[0];
  const options = useMemo(() => {
    const o: VariantOptions = {};
    if (chosen) for (const k of OPTION_KEYS) if (chosen.options[k].trim()) o[k] = chosen.options[k].trim();
    return o;
  }, [chosen]);

  const setType = (t: ModelType) => setForm((f) => ({ ...f, modelType: t, model: {} }));
  return (
    <Section id="sec-model" title="Model params" hint="The 3D model is generated from these values and the variant options. The preview updates as you type.">
      <div className="adm-model">
        <div className="adm-model__form">
          <Select label="Model type" value={form.modelType} onChange={(e) => setType(e.target.value as ModelType)}>
            {MODEL_TYPES.map((t) => (
              <option key={t} value={t}>
                {t.charAt(0).toUpperCase() + t.slice(1)}
              </option>
            ))}
          </Select>
          {fields.map((fl) =>
            fl.kind === "select" ? (
              <Select key={fl.key} label={fl.label} value={form.model[fl.key] ?? ""} onChange={(e) => setForm((f) => ({ ...f, model: { ...f.model, [fl.key]: e.target.value } }))}>
                <option value="">Default</option>
                {(fl.options ?? []).map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
                {form.model[fl.key] && !(fl.options ?? []).includes(form.model[fl.key] ?? "") ? <option value={form.model[fl.key]}>{form.model[fl.key]}</option> : null}
              </Select>
            ) : (
              <Input
                key={fl.key}
                label={fl.label}
                inputMode={fl.kind === "number" ? "decimal" : undefined}
                value={form.model[fl.key] ?? ""}
                hint={fl.hint}
                error={fieldError(errors, `model.${fl.key}`)}
                className={fl.kind === "number" ? "tabular" : ""}
                onChange={(e) => { setForm((f) => ({ ...f, model: { ...f.model, [fl.key]: e.target.value } })); clear(`model.${fl.key}`); }}
              />
            ),
          )}
        </div>
        <div className="adm-model__preview">
          {form.variants.length > 1 ? (
            <Select label="Preview variant" value={chosen?.sku ?? ""} onChange={(e) => setPreviewSku(e.target.value)}>
              {form.variants.map((v) => (
                <option key={v.key} value={v.sku}>
                  {v.sku || v.name || "New variant"}
                </option>
              ))}
            </Select>
          ) : null}
          <Suspense
            fallback={
              <div className="adm-preview">
                <div className="adm-preview__loading">
                  <SweepLoader label="Loading preview" />
                </div>
              </div>
            }
          >
            <ModelPreview model={model} options={options} />
          </Suspense>
        </div>
      </div>
    </Section>
  );
}
