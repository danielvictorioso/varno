import { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { useMe } from "@/api/hooks";
import { Icon } from "@/components/primitives/Icon";
import { useToggleWishlist, useWishlistIds } from "@/features/care/api";

type Props = { productId: string; name: string; className?: string };

/**
 * Heart toggle. Signed in: one shared ids query paints it and a tap flips it at once (rolled back with a toast on failure).
 * Guest: a tap opens a small popover that links to sign-in and returns here.
 */
export function WishlistHeart({ productId, name, className }: Props) {
  const me = useMe();
  const signedIn = !!me.data;
  const ids = useWishlistIds(signedIn);
  const toggle = useToggleWishlist();
  const saved = signedIn && !!ids.data?.includes(productId);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const popId = useId();
  const loc = useLocation();

  useEffect(() => {
    if (!open) return;
    wrap.current?.querySelector<HTMLElement>(".heart__poplink")?.focus({ preventScroll: true });
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        wrap.current?.querySelector<HTMLElement>(".heart__btn")?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const onClick = () => {
    if (!signedIn) {
      if (!me.isPending) setOpen((o) => !o);
      return;
    }
    toggle.mutate({ productId, save: !saved });
  };

  return (
    <span ref={wrap} className={`heart${className ? ` ${className}` : ""}`}>
      <button
        type="button"
        className={`heart__btn${saved ? " heart__btn--on" : ""}`}
        aria-pressed={signedIn ? saved : undefined}
        aria-expanded={signedIn ? undefined : open}
        aria-controls={!signedIn && open ? popId : undefined}
        aria-label={saved ? `Remove ${name} from wishlist` : `Save ${name} to wishlist`}
        onClick={onClick}
      >
        <Icon name={saved ? "heartFill" : "heart"} size={20} />
      </button>
      {open && !signedIn ? (
        <span id={popId} className="heart__pop" role="dialog" aria-label="Sign in to save">
          <span className="heart__poptext">Keep pieces you love in one place.</span>
          <Link className="heart__poplink" to={`/signin?next=${encodeURIComponent(loc.pathname + loc.search)}`}>
            Sign in to save
          </Link>
        </span>
      ) : null}
    </span>
  );
}
