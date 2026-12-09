import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import type { Page, ProductCard, ProductDetail } from "@/api/types";

export type FitWatch = { slug: string; name: string; caseSizeMm: number | null; lugWidthMm: number };
export type FitStrap = { slug: string; name: string; widthMm: number };
export type FitData = { watches: FitWatch[]; straps: FitStrap[] };

async function listAll(category: string): Promise<ProductCard[]> {
  const out: ProductCard[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 5; i++) {
    const page = await api<Page<ProductCard>>("/products", { query: { category, limit: 24, cursor } });
    out.push(...page.items);
    if (!page.nextCursor) break;
    cursor = page.nextCursor;
  }
  return out;
}

/** The compare endpoint takes up to three slugs and returns full specs, so a catalog is read in chunks of three. */
async function detailsOf(slugs: string[]): Promise<ProductDetail[]> {
  const chunks: string[][] = [];
  for (let i = 0; i < slugs.length; i += 3) chunks.push(slugs.slice(i, i + 3));
  const results = await Promise.all(
    chunks.map((c) => (c.length >= 2 ? api<ProductDetail[]>("/products/compare", { query: { slugs: c.join(",") } }) : api<ProductDetail>(`/products/${encodeURIComponent(c[0] ?? "")}`).then((d) => [d]))),
  );
  return results.flat();
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function pickFitData(watches: ProductDetail[], straps: ProductDetail[]): FitData {
  return {
    watches: watches.flatMap((w) => {
      const lug = num(w.specs.lugWidthMm);
      return lug === null ? [] : [{ slug: w.slug, name: w.name, caseSizeMm: num(w.specs.caseSizeMm), lugWidthMm: lug }];
    }),
    straps: straps.flatMap((s) => {
      const width = num(s.specs.widthMm);
      return width === null ? [] : [{ slug: s.slug, name: s.name, widthMm: width }];
    }),
  };
}

export function useFitData() {
  return useQuery({
    queryKey: ["fit-data"],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<FitData> => {
      const [w, s] = await Promise.all([listAll("watches"), listAll("straps")]);
      const [wd, sd] = await Promise.all([detailsOf(w.map((p) => p.slug)), detailsOf(s.map((p) => p.slug))]);
      return pickFitData(wd, sd);
    },
  });
}
