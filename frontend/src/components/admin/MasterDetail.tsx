import { useSyncExternalStore, type ReactNode } from "react";

const QUERY = "(min-width: 1280px)";

function subscribe(cb: () => void) {
  const mq = window.matchMedia(QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

/** True at 1280px and wider, where detail opens in a side panel instead of a full page. */
export function useWide(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
}

/**
 * Table plus detail. At >= 1280 the detail is a right-side panel next to the list; below that the
 * detail replaces the list as a full page. `detail` is null when nothing is selected.
 */
export function MasterDetail({ list, detail, detailLabel }: { list: ReactNode; detail: ReactNode | null; detailLabel: string }) {
  const wide = useWide();
  if (!wide) return <>{detail ?? list}</>;
  return (
    <div className={`adm-master${detail ? " adm-master--open" : ""}`}>
      <div className="adm-master__list">{list}</div>
      {detail ? (
        <aside className="adm-master__panel" aria-label={detailLabel}>
          {detail}
        </aside>
      ) : null}
    </div>
  );
}
