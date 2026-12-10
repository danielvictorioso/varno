import type { Address, ShippingAddress } from "@/api/types";
import { countryName } from "@/lib/format";

export const NEW_ADDRESS = "new";

export const toShipping = (a: Address): ShippingAddress => ({
  fullName: a.fullName,
  line1: a.line1,
  ...(a.line2 ? { line2: a.line2 } : {}),
  city: a.city,
  region: a.region,
  postalCode: a.postalCode,
  country: a.country,
  ...(a.phone ? { phone: a.phone } : {}),
});

/** Which saved address is selected: the shopper's choice, else the default, else the first; null when there are none or they chose a new one. */
export function pickAddress(list: Address[], choice: string | null): Address | null {
  if (list.length === 0 || choice === NEW_ADDRESS) return null;
  return list.find((a) => a.id === choice) ?? list.find((a) => a.isDefaultShipping) ?? list[0] ?? null;
}

/** Saved addresses as radios, the default preselected, with a last option that reveals the form. */
export function AddressPicker({ addresses, value, onChange }: { addresses: Address[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="addrpick" role="radiogroup" aria-label="Saved addresses">
      {addresses.map((a) => (
        <label key={a.id} aria-label={`${a.fullName}${a.isDefaultShipping ? ", default" : ""}`} className={`radio addrpick__opt${value === a.id ? " radio--on" : ""}`}>
          <input type="radio" name="address" value={a.id} checked={value === a.id} onChange={() => onChange(a.id)} />
          <span className="radio__text">
            <strong>
              {a.fullName}
              {a.isDefaultShipping ? <span className="addrpick__tag"> Default</span> : null}
            </strong>
            <span className="muted">
              {a.line1}
              {a.line2 ? `, ${a.line2}` : ""}, {a.city}, {a.region} {a.postalCode}, {countryName(a.country)}
            </span>
          </span>
        </label>
      ))}
      <label aria-label="Use a different address" className={`radio addrpick__opt${value === NEW_ADDRESS ? " radio--on" : ""}`}>
        <input type="radio" name="address" value={NEW_ADDRESS} checked={value === NEW_ADDRESS} onChange={() => onChange(NEW_ADDRESS)} />
        <span className="radio__text">
          <strong>Use a different address</strong>
        </span>
      </label>
    </div>
  );
}
