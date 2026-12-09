import { useCallback, useState } from "react";
import type { ReactNode } from "react";
import { Button } from "@/components/primitives/Button";
import { Icon } from "@/components/primitives/Icon";

const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Horizontal scroll-snap rail whose first and last cards sit on the page gutter, with an edge fade where more is hidden.
 * `head` receives the prev/next buttons (hidden under 768px, where the rail is swiped) so the caller places them in its section header.
 */
export function Rail({ label, head, children }: { label: string; head?: (controls: ReactNode) => ReactNode; children: ReactNode }) {
  const [track, setTrack] = useState<HTMLUListElement | null>(null);
  const [edges, setEdges] = useState({ canPrev: false, canNext: false });

  // A ref callback (not an effect): it measures on scroll, on resize of the track or any card, and when cards are added or removed.
  const attach = useCallback((el: HTMLUListElement | null) => {
    setTrack(el);
    if (!el) return;
    const measure = () => {
      const canPrev = el.scrollLeft > 1;
      const canNext = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      setEdges((s) => (s.canPrev === canPrev && s.canNext === canNext ? s : { canPrev, canNext }));
    };
    const ro = new ResizeObserver(measure);
    const watchChildren = () => {
      ro.disconnect();
      ro.observe(el);
      for (const child of Array.from(el.children)) ro.observe(child);
    };
    const mo = new MutationObserver(watchChildren);
    mo.observe(el, { childList: true });
    el.addEventListener("scroll", measure, { passive: true });
    watchChildren();
    measure();
    return () => {
      el.removeEventListener("scroll", measure);
      ro.disconnect();
      mo.disconnect();
    };
  }, []);

  const page = useCallback(
    (dir: -1 | 1) => {
      if (!track) return;
      const gutter = parseFloat(getComputedStyle(track).paddingInlineStart) || 0;
      track.scrollBy({ left: dir * (track.clientWidth - gutter * 2), behavior: reduceMotion() ? "auto" : "smooth" });
    },
    [track],
  );

  const fade = edges.canPrev && edges.canNext ? "both" : edges.canPrev ? "start" : edges.canNext ? "end" : "none";
  const controls = (
    <div className="rail__controls" hidden={!edges.canPrev && !edges.canNext}>
      <Button variant="secondary" className="rail__btn" aria-label="Previous" disabled={!edges.canPrev} onClick={() => page(-1)}>
        <Icon name="arrowLeft" size={20} />
      </Button>
      <Button variant="secondary" className="rail__btn" aria-label="Next" disabled={!edges.canNext} onClick={() => page(1)}>
        <Icon name="arrowRight" size={20} />
      </Button>
    </div>
  );

  return (
    <>
      {head?.(controls)}
      <div className="rail" role="region" aria-label={label} data-fade={fade}>
        <ul
          className="rail__track"
          ref={attach}
          onFocus={(e) => e.target.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reduceMotion() ? "auto" : "smooth" })}
        >
          {children}
        </ul>
      </div>
    </>
  );
}
