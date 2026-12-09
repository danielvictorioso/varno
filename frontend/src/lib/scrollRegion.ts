/** Props that make a scrolling container reachable and named for keyboard and screen reader users. */
export function scrollRegion(label: string) {
  return { tabIndex: 0, role: "region", "aria-label": label } as const;
}
