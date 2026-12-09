import type { ButtonHTMLAttributes } from "react";
import { SweepLoader } from "@/components/primitives/SweepLoader";

export type ButtonProps = {
  variant: "primary" | "secondary" | "quiet" | "destructive";
  size?: "md" | "sm";
  loading?: boolean;
} & ButtonHTMLAttributes<HTMLButtonElement>;

export function Button({ variant, size = "md", loading = false, disabled, className, children, type = "button", ...rest }: ButtonProps) {
  const cls = ["btn", `btn--${variant}`, size === "sm" ? "btn--sm" : "", className ?? ""].filter(Boolean).join(" ");
  return (
    <button {...rest} type={type} className={cls} disabled={disabled || loading} aria-busy={loading || undefined}>
      {loading ? <SweepLoader label="Working" size={20} /> : null}
      <span className="btn__label">{children}</span>
    </button>
  );
}
