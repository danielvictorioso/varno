import { ProductImage } from "@/components/product/ProductImage";
import { motion } from "motion/react";
import { useState } from "react";
import { Link } from "react-router";
import { Icon } from "@/components/primitives/Icon";
import { Skeleton } from "@/components/primitives/Skeleton";
import { formatMoney } from "@/lib/format";
import { useCartActions } from "@/features/cart/useCart";
import type { Cart, CartLine } from "@/api/types";

const MAX_QTY = 10;

function Line({ line, onNavigate }: { line: CartLine; onNavigate?: () => void }) {
  const { setQuantity, remove } = useCartActions();
  const cap = Math.min(MAX_QTY, Math.max(line.available, 0));
  const over = line.quantity > line.available;
  const changed = line.currentPriceCents !== line.unitPriceCents;
  const [limit, setLimit] = useState<string | null>(null);
  const nudge = (el: HTMLElement) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.animate([{ transform: "translateX(0)" }, { transform: "translateX(-3px)" }, { transform: "translateX(3px)" }, { transform: "translateX(0)" }], { duration: 180 });
  };
  const set = (e: React.MouseEvent<HTMLButtonElement>, q: number) => {
    setLimit(null);
    if (q > cap) {
      setLimit(cap >= MAX_QTY ? `Max ${MAX_QTY} per order` : `Only ${line.available} available`);
      nudge(e.currentTarget.parentElement as HTMLElement);
      return;
    }
    if (q < 1) return;
    setQuantity.mutate({ lineId: line.id, quantity: q });
  };
  return (
    <motion.li className="line" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 380, damping: 36 }}>
      <Link to={`/p/${line.productSlug}`} className="line__img" onClick={onNavigate} aria-label={line.productName}>
        <ProductImage src={line.image?.url} alt={line.image?.alt ?? line.productName} name={line.productName} width={72} height={90} loading="lazy" />
      </Link>
      <div className="line__body">
        <Link to={`/p/${line.productSlug}`} className="line__name clamp-2" title={line.productName} onClick={onNavigate}>
          {line.productName}
        </Link>
        <p className="line__variant">{line.variantName}</p>
        {changed || line.quantity > 1 ? (
          <p className="line__price tabular">
            {changed ? <s className="line__old">{formatMoney(line.unitPriceCents)}</s> : null}
            <span>{formatMoney(changed ? line.currentPriceCents : line.unitPriceCents)} each</span>
          </p>
        ) : null}
        {changed ? <p className="line__note">Price updated. We'll confirm the new total at checkout.</p> : null}
        {over ? (
          <p className="line__note line__note--error" role="alert">
            <Icon name="alert" size={16} />
            {line.available === 0 ? "Sold out. Remove this item to continue." : `Only ${line.available} available. Reduce the quantity.`}
          </p>
        ) : line.available > 0 && line.available <= 3 ? (
          <p className="line__note">Only {line.available} left.</p>
        ) : null}
        <div className="line__controls">
          <div className="stepper" role="group" aria-label={`Quantity for ${line.productName}`}>
            <button type="button" className="stepper__btn" aria-label="Decrease quantity" disabled={line.quantity <= 1} onClick={(e) => set(e, line.quantity - 1)}>
              <Icon name="minus" size={20} />
            </button>
            <output className="stepper__value tabular" aria-live="polite">
              {line.quantity}
            </output>
            <button type="button" className="stepper__btn" aria-label="Increase quantity" onClick={(e) => set(e, line.quantity + 1)}>
              <Icon name="plus" size={20} />
            </button>
          </div>
          <button type="button" className="line__remove" aria-label={`Remove ${line.productName}`} onClick={() => remove.mutate({ lineId: line.id })}>
            <Icon name="trash" size={20} />
          </button>
        </div>
        <p className="line__limit" role="status" aria-live="polite">
          {limit}
        </p>
      </div>
      <p className="line__total tabular">{formatMoney(line.lineTotalCents)}</p>
    </motion.li>
  );
}

export function CartLines({ cart, onNavigate }: { cart: Cart; onNavigate?: () => void }) {
  return (
    <ul className="lines">
      {cart.lines.map((l) => (
        <Line key={l.id} line={l} onNavigate={onNavigate} />
      ))}
    </ul>
  );
}

export function CartLinesSkeleton() {
  return (
    <ul className="lines" aria-hidden="true">
      {[0, 1].map((i) => (
        <li key={i} className="line">
          <Skeleton width={72} height={90} />
          <div className="line__body">
            <Skeleton width="70%" height={18} />
            <Skeleton width="45%" height={14} style={{ marginTop: 8 }} />
            <Skeleton width={112} height={44} style={{ marginTop: 12 }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
