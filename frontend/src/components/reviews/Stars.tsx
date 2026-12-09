import { Icon } from "@/components/primitives/Icon";

/** Read-only star row in ink; the filled row is clipped to the value so averages like 4.3 read exactly. */
export function Stars({ value, size = 20 }: { value: number; size?: number }) {
  const pct = Math.max(0, Math.min(5, value)) * 20;
  const row = (icon: "star" | "starFill") => (
    <span className="stars__row" style={{ width: size * 5 }}>
      {[0, 1, 2, 3, 4].map((i) => (
        <Icon key={i} name={icon} size={size} />
      ))}
    </span>
  );
  return (
    <span className="stars" style={{ width: size * 5, height: size }} aria-hidden="true">
      {row("star")}
      <span className="stars__fill" style={{ width: `${pct}%` }}>
        {row("starFill")}
      </span>
    </span>
  );
}
