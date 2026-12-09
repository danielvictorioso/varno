import { motion } from "motion/react";

export type SwatchProps = {
  label: string;
  color: string;
  selected: boolean;
  onSelect: () => void;
  disabled?: boolean;
  group?: string;
};

export function Swatch({ label, color, selected, onSelect, disabled, group = "swatch" }: SwatchProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={label}
      title={label}
      disabled={disabled}
      className={`swatch${selected ? " swatch--on" : ""}`}
      onClick={onSelect}
    >
      <span className="swatch__chip" style={{ background: color }} />
      {selected ? <motion.span layoutId={`${group}-marker`} className="swatch__marker" transition={{ type: "spring", stiffness: 380, damping: 36 }} /> : null}
    </button>
  );
}
