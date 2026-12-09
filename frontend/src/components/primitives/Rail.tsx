import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Button } from "@/components/primitives/Button";
import { Icon } from "@/components/primitives/Icon";

const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Horizontal scroll-snap rail whose first and last cards sit on the page gutter, with an edge fade where more is hidden.
 * `head` receives the prev/next buttons (hidden under 768px, where the rail is swiped) so the caller places them in its section header.
 * `itemKey` changes when the items do, so the edge state is measured again.
 */
export function Rail({ label, itemKey, head, children }: { label: string; itemKey: string | number; head?: (controls: ReactNode) => ReactNode; children: ReactNode }) {
  const [track, setTrack] = useState<HTMLUListElement | null>(null);
  const [edges, setEdges] = useState({ canPrev: false, canNext: false });

  useEffect(() => {
    if (!track) return;
    const measure = () => {
      const canPrev = track.scrollLeft > 1;
      const canNext = track.scrollLeft + track.clientWidth < track.scrollWidth - 1;
      setEdges((s) => (s.canPrev === canPrev && s.canNext === canNext ? s : { canPrev, canNext }));
    };
    track.addEventListener("scroll", measure, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(track);
    for (const child of Array.from(track.children)) ro.observe(child);
    return () => {
      track.removeEventListener("scroll", measure);
      ro.disconnect();
    };
  }, [track, itemKey]);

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
    <div className="rail__controls">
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
          ref={setTrack}
          onFocus={(e) => e.target.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reduceMotion() ? "auto" : "smooth" })}
        >
          {children}
        </ul>
      </div>
    </>
  );
}
