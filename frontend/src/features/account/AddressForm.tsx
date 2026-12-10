import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError } from "@/api/errors";
import type { Address, AddressInput } from "@/api/types";
import { Input, Select } from "@/components/primitives/Field";
import { FormActions, InlineError } from "@/features/account/parts";

// Same countries and required-field wording as checkout, so one address reads the same in both places.
const COUNTRIES: [string, string][] = [
  ["US", "United States"],
  ["CA", "Canada"],
  ["GB", "United Kingdom"],
  ["DE", "Germany"],
  ["FR", "France"],
  ["AU", "Australia"],
];

const REQUIRED: Record<string, string> = {
  fullName: "Enter the name for the delivery.",
  line1: "Enter a street address.",
  city: "Enter a city.",
  region: "Enter a state or region.",
  postalCode: "Enter a postal code.",
  country: "Choose a country.",
};

type Values = { label: string; fullName: string; line1: string; line2: string; city: string; region: string; postalCode: string; country: string; phone: string; isDefaultShipping: boolean };

const EMPTY: Values = { label: "", fullName: "", line1: "", line2: "", city: "", region: "", postalCode: "", country: "US", phone: "", isDefaultShipping: false };

export function validateAddress(v: Values): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const k of Object.keys(REQUIRED) as (keyof typeof REQUIRED)[]) if (!String(v[k as keyof Values]).trim()) errors[k] = REQUIRED[k] as string;
  return errors;
}

function toInput(v: Values): AddressInput {
  return {
    fullName: v.fullName.trim(),
    line1: v.line1.trim(),
    ...(v.line2.trim() ? { line2: v.line2.trim() } : {}),
    city: v.city.trim(),
    region: v.region.trim(),
    postalCode: v.postalCode.trim(),
    country: v.country,
    ...(v.phone.trim() ? { phone: v.phone.trim() } : {}),
    ...(v.label.trim() ? { label: v.label.trim() } : {}),
    isDefaultShipping: v.isDefaultShipping,
  };
}

type Props = {
  /** The address being edited; omit to add a new one. */
  address?: Address;
  /** The first address always becomes the default, so the checkbox is hidden then. */
  isFirst: boolean;
  saving: boolean;
  error: ApiError | null;
  onSubmit: (input: AddressInput) => void;
  onCancel: () => void;
};

export function AddressForm({ address, isFirst, saving, error, onSubmit, onCancel }: Props) {
  const [v, setV] = useState<Values>(
    address
      ? { label: address.label ?? "", fullName: address.fullName, line1: address.line1, line2: address.line2 ?? "", city: address.city, region: address.region, postalCode: address.postalCode, country: address.country, phone: address.phone ?? "", isDefaultShipping: address.isDefaultShipping }
      : EMPTY,
  );
  const [local, setLocal] = useState<Record<string, string>>({});
  const set = (k: keyof Values) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setV((x) => ({ ...x, [k]: e.target.value }));
    setLocal((l) => (k in l ? Object.fromEntries(Object.entries(l).filter(([key]) => key !== k)) : l));
  };
  const fe = (field: string): string | undefined => {
    const m = local[field] ?? error?.fieldMessage(field);
    return m === "This field is required." ? (REQUIRED[field] ?? m) : m;
  };
  const form = useRef<HTMLFormElement>(null);
  const focusInvalid = useRef(false);
  useEffect(() => {
    form.current?.querySelector<HTMLElement>("input")?.focus({ preventScroll: false });
  }, []);
  useEffect(() => {
    if (!focusInvalid.current) return;
    focusInvalid.current = false;
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [local]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const errors = validateAddress(v);
    focusInvalid.current = true;
    setLocal(errors);
    if (Object.keys(errors).length > 0) return;
    onSubmit(toInput(v));
  };
  const banner = error && error.errors.length === 0 ? (error.code === "address_limit" ? "You can save up to 10 addresses. Remove one to add another." : (error.detail ?? error.title)) : null;
  const lockedDefault = isFirst || !!address?.isDefaultShipping;
  return (
    <form ref={form} className="aform" onSubmit={submit} noValidate aria-busy={saving} aria-label={address ? "Edit address" : "Add address"}>
      {banner ? <InlineError>{banner}</InlineError> : null}
      <Input label="Label (optional)" placeholder="Home, Work" maxLength={40} value={v.label} onChange={set("label")} error={fe("label")} />
      <Input label="Full name" autoComplete="name" value={v.fullName} onChange={set("fullName")} error={fe("fullName")} required />
      <Input label="Address" autoComplete="address-line1" value={v.line1} onChange={set("line1")} error={fe("line1")} required />
      <Input label="Apartment, suite (optional)" autoComplete="address-line2" value={v.line2} onChange={set("line2")} error={fe("line2")} />
      <div className="form__pair">
        <Input label="City" autoComplete="address-level2" value={v.city} onChange={set("city")} error={fe("city")} required />
        <Input label="State or region" autoComplete="address-level1" value={v.region} onChange={set("region")} error={fe("region")} required />
      </div>
      <div className="form__pair">
        <Input label="Postal code" autoComplete="postal-code" value={v.postalCode} onChange={set("postalCode")} error={fe("postalCode")} required />
        <Select label="Country" autoComplete="country" value={v.country} onChange={set("country")} error={fe("country")}>
          {COUNTRIES.map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </Select>
      </div>
      <Input label="Phone (optional)" type="tel" autoComplete="tel" value={v.phone} onChange={set("phone")} error={fe("phone")} />
      {lockedDefault ? null : (
        <label className="acheck">
          <input type="checkbox" checked={v.isDefaultShipping} onChange={(e) => setV((x) => ({ ...x, isDefaultShipping: e.target.checked }))} />
          <span>Use as my default shipping address</span>
        </label>
      )}
      <FormActions saving={saving} saveLabel={address ? "Save address" : "Add address"} onCancel={onCancel} />
    </form>
  );
}
