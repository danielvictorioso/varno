import type { ButtonHTMLAttributes } from "react";

export function Chip({ selected, className, ...rest }: { selected?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" aria-pressed={selected} className={`chip${selected ? " chip--on" : ""} ${className ?? ""}`} {...rest} />;
}
