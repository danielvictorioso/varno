import { request, type FullConfig } from "@playwright/test";

/**
 * The suite buys and carts real stock on a shared database, so earlier runs (and manual QA) drain it until
 * "Add to cart" turns into "Sold out". Before every run, sign in as the seeded admin and top every active
 * variant up to RESTOCK available through the admin API, so each run starts from the same stock.
 */
const RESTOCK = 50;

type Page<T> = { items: T[]; nextCursor: string | null };
type AdminVariant = { id: string; isActive: boolean; stockOnHand: number; stockReserved: number };

export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0]?.use.baseURL ?? "http://localhost:8088";
  const api = await request.newContext({ baseURL, extraHTTPHeaders: { "X-Requested-With": "store" } });
  try {
    const login = await api.post("/api/v1/auth/login", {
      data: {
        email: process.env.SEED__ADMINEMAIL ?? "admin@varno.test",
        // Local-only default from docker-compose.yml; override with SEED__ADMINPASSWORD.
        password: process.env.SEED__ADMINPASSWORD ?? "change-me-admin-local",
      },
    });
    if (!login.ok()) throw new Error(`e2e setup: admin sign-in failed (${login.status()})`);

    let cursor: string | null = null;
    do {
      const res = await api.get("/api/v1/admin/products", { params: { limit: 48, ...(cursor ? { cursor } : {}) } });
      if (!res.ok()) throw new Error(`e2e setup: admin products failed (${res.status()})`);
      const page = (await res.json()) as Page<{ id: string }>;
      for (const p of page.items) {
        const detail = await api.get(`/api/v1/admin/products/${p.id}`);
        if (!detail.ok()) throw new Error(`e2e setup: product ${p.id} failed (${detail.status()})`);
        const { variants } = (await detail.json()) as { variants: AdminVariant[] };
        for (const v of variants) {
          if (!v.isActive || v.stockOnHand - v.stockReserved >= RESTOCK) continue;
          const patch = await api.patch(`/api/v1/admin/variants/${v.id}/stock`, {
            data: { stockOnHand: v.stockReserved + RESTOCK },
          });
          if (!patch.ok()) throw new Error(`e2e setup: restock ${v.id} failed (${patch.status()})`);
        }
      }
      cursor = page.nextCursor;
    } while (cursor);
  } finally {
    await api.dispose();
  }
}
