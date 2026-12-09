import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 360, height: 740 } });

test("product page at 360: sticky bar never covers the footer, tap targets are 44px", async ({ page }) => {
  await page.goto("/p/harbor-39");
  await expect(page.getByRole("heading", { level: 1, name: "Harbor 39" })).toBeVisible();
  for (const loc of [page.locator(".crumbs a").first(), page.getByRole("link", { name: "Cart", exact: true }).last()]) {
    const box = await loc.boundingBox();
    expect(box && box.width).toBeGreaterThanOrEqual(43.5);
    expect(box && box.height).toBeGreaterThanOrEqual(43.5);
  }
  await page.evaluate("window.scrollTo(0, document.body.scrollHeight)");
  await expect(page.locator(".stickybar--on")).toBeVisible();
  const legal = await page.locator(".footer__legal").boundingBox();
  const bar = await page.locator(".stickybar").boundingBox();
  expect(legal && bar && legal.y + legal.height <= bar.y + 0.5).toBe(true);
});

test("a stale cart tab refetches the server cart after a 404", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const a = await ctx.newPage();
  await a.goto("/p/harbor-39");
  const added = a.waitForResponse((r) => r.url().includes("/cart/items") && r.request().method() === "POST" && r.ok());
  await a.locator(".pdp__cta").getByRole("button", { name: "Add to cart" }).click();
  await added;
  await expect(a.getByRole("dialog", { name: "Your cart" })).toBeVisible();
  await a.keyboard.press("Escape");
  await a.goto("/cart");
  await expect(a.getByText("Harbor 39").first()).toBeVisible();
  const b = await ctx.newPage();
  await b.goto("/cart");
  await b.getByRole("button", { name: /remove/i }).first().click();
  await expect(b.getByText(/empty/i).first()).toBeVisible();
  // Tab A still shows the removed line; changing it hits a 404 and must resync.
  await a.getByRole("button", { name: /increase|plus|\+/i }).first().click();
  await expect(a.getByText(/empty/i).first()).toBeVisible();
  await ctx.close();
});
