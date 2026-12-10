import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import { Link, useLocation } from "react-router";
import { Button } from "@/components/primitives/Button";
import { Icon } from "@/components/primitives/Icon";
import { ProductImage } from "@/components/product/ProductImage";
import { COMPARE_MAX, compareStore, useCompareState } from "@/features/catalog/compareStore";

const HIDDEN_ON = ["/compare", "/checkout"];

export function CompareTray() {
  const { items, full } = useCompareState();
  const { pathname } = useLocation();
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const hidden = HIDDEN_ON.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const shown = items.length > 0 && !hidden;

  // Keep page content clear of the tray, and sit above the product page's sticky add bar.
  useEffect(() => {
    const el = ref.current;
    if (!shown || !el) return;
    const body = document.body;
    const sync = () => body.style.setProperty("--compare-h", `${el.offsetHeight}px`);
    sync();
    body.classList.add("has-compare");
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => {
      ro.disconnect();
      body.classList.remove("has-compare");
      body.style.removeProperty("--compare-h");
    };
  }, [shown]);

  useEffect(() => {
    if (!full) return;
    const t = window.setTimeout(() => compareStore.dismissNotice(), 6000);
    return () => window.clearTimeout(t);
  }, [full]);

  const href = `/compare?p=${items.map((i) => encodeURIComponent(i.slug)).join(",")}`;
  return (
    <AnimatePresence>
      {shown ? (
        <motion.section
          key="tray"
          ref={ref}
          className="cmp-tray"
          aria-label="Compare tray"
          initial={reduce ? { opacity: 0 } : { y: "100%" }}
          animate={reduce ? { opacity: 1, transition: { duration: 0.12 } } : { y: 0, transition: { type: "spring", stiffness: 380, damping: 36 } }}
          exit={reduce ? { opacity: 0, transition: { duration: 0.12 } } : { y: "100%", transition: { type: "spring", stiffness: 380, damping: 36 } }}
        >
          <div className="container cmp-tray__row">
            <ul className="cmp-tray__items">
              {items.map((i) => (
                <li key={i.slug} className="cmp-tray__item">
                  <ProductImage src={i.image?.url} alt="" kind={i.kind} width={48} height={60} />
                  <span className="cmp-tray__name clamp-2">{i.name}</span>
                  <button type="button" className="cmp-tray__remove" aria-label={`Remove ${i.name} from comparison`} onClick={() => compareStore.remove(i.slug)}>
                    <Icon name="close" size={16} />
                  </button>
                </li>
              ))}
            </ul>
            <div className="cmp-tray__side">
              <p className="cmp-tray__msg" role="status">
                {full
                  ? `You can compare up to ${COMPARE_MAX} products. Remove one to add another.`
                  : items.length < 2
                    ? "Add one more to compare."
                    : ""}
              </p>
              <div className="cmp-tray__actions">
                <Button variant="quiet" onClick={() => compareStore.clear()}>
                  Clear
                </Button>
                {items.length >= 2 ? (
                  <Link to={href} className="btn btn--secondary">
                    <span className="btn__label">Compare ({items.length})</span>
                  </Link>
                ) : null}
              </div>
            </div>
          </div>
        </motion.section>
      ) : null}
    </AnimatePresence>
  );
}
