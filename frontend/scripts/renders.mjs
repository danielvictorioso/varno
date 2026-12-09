// Renders every seeded variant from its procedural 3D model into public/renders/<sku>.webp (4:5).
// Needs the API and the Vite dev server: `npm run dev` in one shell, then `npm run renders`.
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const base = process.env.RENDER_BASE_URL ?? "http://localhost:5173";
const only = process.env.RENDER_ONLY;
const skipExisting = process.env.RENDER_SKIP_EXISTING === "1";
const out = fileURLToPath(new URL("../public/renders/", import.meta.url));
await mkdir(out, { recursive: true });

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 800, height: 1000 } });
page.on("pageerror", (e) => console.error("page error:", e.message));

const list = [];
let cursor = "";
do {
  const res = await (await fetch(`${base}/api/v1/products?limit=48${cursor ? `&cursor=${cursor}` : ""}`)).json();
  list.push(...res.items);
  cursor = res.nextCursor ?? "";
} while (cursor);

let n = 0;
for (const p of list) {
  const detail = await (await fetch(`${base}/api/v1/products/${p.slug}`)).json();
  for (const v of detail.variants) {
    if (only && !only.split(",").some((s) => v.sku.includes(s))) continue;
    if (skipExisting && existsSync(`${out}${v.sku}.webp`)) continue;
    await page.goto(`${base}/__render?slug=${p.slug}&sku=${v.sku}`);
    await page.waitForFunction(() => window.__renderReady === true, null, { timeout: 60000 });
    const data = await page.evaluate(() => document.querySelector("#render-root canvas").toDataURL("image/webp", 0.88));
    await writeFile(`${out}${v.sku}.webp`, Buffer.from(data.split(",")[1], "base64"));
    n++;
    console.log("rendered", v.sku);
  }
}
await browser.close();
console.log(`done: ${n} stills`);
