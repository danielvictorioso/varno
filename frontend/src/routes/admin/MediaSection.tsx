import { useCallback, useRef, useState, type DragEvent } from "react";
import { uploadErrorMessage, uploadImage } from "@/api/adminCare";
import { ReorderControls, moveItem, useDragReorder } from "@/components/admin/reorder";
import { ProductImage } from "@/components/product/ProductImage";
import { Button } from "@/components/primitives/Button";
import { Icon } from "@/components/primitives/Icon";
import { Input, Select } from "@/components/primitives/Field";
import { Section, type SectionProps } from "@/routes/admin/EditorSections";
import { fieldError, newKey, type ImageForm } from "@/routes/admin/productForm";

type Upload = { id: string; file: File; progress: number; error: string | null };

const ACCEPT = "image/jpeg,image/png,image/webp";

function update<T extends { key: string }>(list: T[], key: string, patch: Partial<T>): T[] {
  return list.map((x) => (x.key === key ? { ...x, ...patch } : x));
}

/** One upload's progress line: a signal bar that fills with the bytes sent, then sweeps while the server re-encodes. */
export function UploadLine({ upload, onRetry, onDismiss }: { upload: Upload; onRetry: () => void; onDismiss: () => void }) {
  const failed = upload.error !== null;
  const processing = !failed && upload.progress >= 1;
  return (
    <li className={`adm-upload${failed ? " adm-upload--error" : ""}`}>
      <div className="adm-upload__meta">
        <span className="adm-upload__name">{upload.file.name}</span>
        {failed ? null : (
          <span className="adm-muted tabular" aria-live="off">
            {processing ? "Processing" : `${Math.round(upload.progress * 100)}%`}
          </span>
        )}
        {failed ? (
          <span className="adm-upload__actions">
            <Button variant="quiet" size="sm" onClick={onRetry}>
              Retry
            </Button>
            <Button variant="quiet" size="sm" onClick={onDismiss}>
              Dismiss
            </Button>
          </span>
        ) : null}
      </div>
      {failed ? (
        <p className="field__error" role="alert">
          <Icon name="alert" size={16} />
          <span>{upload.error}</span>
        </p>
      ) : (
        <div
          className={`adm-upload__line${processing ? " adm-upload__line--sweep" : ""}`}
          role="progressbar"
          aria-label={`Uploading ${upload.file.name}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(upload.progress * 100)}
        >
          <span style={{ width: `${Math.round(upload.progress * 100)}%` }} />
        </div>
      )}
    </li>
  );
}

export function MediaSection({ form, setForm, errors, clear }: SectionProps) {
  const skus = form.variants.map((v) => v.sku.trim()).filter(Boolean);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [hot, setHot] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const patch = (key: string, p: Partial<ImageForm>) => setForm((f) => ({ ...f, images: update(f.images, key, p) }));
  const move = useCallback((from: number, to: number) => setForm((f) => ({ ...f, images: moveItem(f.images, from, to) })), [setForm]);
  const drag = useDragReorder(move);

  const start = useCallback(
    (id: string, file: File) => {
      setUploads((u) => u.map((x) => (x.id === id ? { ...x, progress: 0, error: null } : x)));
      uploadImage(file, (p) => setUploads((u) => u.map((x) => (x.id === id ? { ...x, progress: p } : x)))).then(
        (r) => {
          // A success settles the panel: drop this upload and any stale failure.
          setUploads((u) => u.filter((x) => x.id !== id && x.error === null));
          setForm((f) => ({ ...f, images: [...f.images, { key: newKey(), url: r.url, alt: "", variantSku: "" }] }));
        },
        // At most one error is shown: the newest replaces any earlier failed upload.
        (e: unknown) =>
          setUploads((u) => u.filter((x) => x.id === id || x.error === null).map((x) => (x.id === id ? { ...x, error: uploadErrorMessage(e) } : x))),
      );
    },
    [setForm],
  );

  const add = useCallback(
    (files: File[]) => {
      const fresh = files.map((file) => ({ id: newKey(), file, progress: 0, error: null as string | null }));
      if (fresh.length === 0) return;
      setUploads((u) => [...u, ...fresh]);
      for (const x of fresh) start(x.id, x.file);
    },
    [start],
  );

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setHot(false);
    add(Array.from(e.dataTransfer.files));
  };

  return (
    <Section
      id="sec-media"
      title="Media"
      hint="Upload JPEG, PNG or WebP up to 8 MB. Every image needs alt text. The first image is the product's main still."
      action={
        <Button variant="secondary" size="sm" onClick={() => setForm((f) => ({ ...f, images: [...f.images, { key: newKey(), url: "", alt: "", variantSku: "" }] }))}>
          Add by URL
        </Button>
      }
    >
      <div
        className={`adm-drop${hot ? " adm-drop--hot" : ""}`}
        role="group"
        aria-label="Image upload"
        onDragOver={(e) => {
          if (Array.from(e.dataTransfer.types).includes("Files")) {
            e.preventDefault();
            setHot(true);
          }
        }}
        onDragLeave={() => setHot(false)}
        onDrop={onDrop}
      >
        <p className="adm-drop__text">Drop images here</p>
        <Button variant="secondary" size="sm" onClick={() => fileInput.current?.click()}>
          Choose files
        </Button>
        <input
          ref={fileInput}
          className="adm-drop__input"
          type="file"
          accept={ACCEPT}
          multiple
          tabIndex={-1}
          aria-label="Choose image files"
          onChange={(e) => {
            add(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </div>

      {uploads.length > 0 ? (
        <ul className="adm-uploads" aria-label="Uploads">
          {uploads.map((u) => (
            <UploadLine key={u.id} upload={u} onRetry={() => start(u.id, u.file)} onDismiss={() => setUploads((all) => all.filter((x) => x.id !== u.id))} />
          ))}
        </ul>
      ) : null}

      {form.images.length === 0 && uploads.length === 0 ? <p className="adm-muted">No images yet. The storefront shows a placeholder until you add one.</p> : null}
      <ul className="adm-rows">
        {form.images.map((im, i) => (
          <li className="adm-row adm-imgrow" key={im.key} {...drag.rowProps(i)}>
            <ProductImage className="adm-thumb adm-thumb--lg" src={im.url || null} alt="" width={48} height={60} />
            <div className="adm-row__grid adm-row__grid--media">
              <Input
                label="Alt text"
                value={im.alt}
                required
                hint={im.alt.trim() ? undefined : "Required. Describe the image for screen readers."}
                error={fieldError(errors, `images[${i}].alt`)}
                onChange={(e) => {
                  patch(im.key, { alt: e.target.value });
                  clear(`images[${i}].alt`);
                }}
              />
              <Input
                label="Image URL"
                value={im.url}
                error={fieldError(errors, `images[${i}].url`)}
                placeholder="/media/example.webp"
                onChange={(e) => {
                  patch(im.key, { url: e.target.value });
                  clear(`images[${i}].url`);
                }}
              />
              <Select label="Variant" value={im.variantSku} error={fieldError(errors, `images[${i}].variantSku`)} onChange={(e) => patch(im.key, { variantSku: e.target.value })}>
                <option value="">All variants</option>
                {skus.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </div>
            <div className="adm-row__side adm-imgrow__side">
              <ReorderControls index={i} count={form.images.length} label={`image ${i + 1}`} handleProps={drag.handleProps(i)} onMove={(to) => move(i, to)} />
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
