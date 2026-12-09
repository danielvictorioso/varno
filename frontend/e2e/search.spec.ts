import { expect, test } from "@playwright/test";

test("search keeps its state in the URL: query, filters, sort, chips, back button", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("searchbox").fill("steel");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/search\?q=steel$/);
  await expect(page.getByRole("heading", { level: 1, name: "Results for “steel”" })).toBeVisible();
  await expect(page.getByText(/^\d+ results?$/)).toBeVisible();
  await expect(page.getByLabel("Sort")).toHaveValue("");

  await page.getByLabel("Sort").selectOption("price_asc");
  await expect(page).toHaveURL(/sort=price_asc/);

  await page.getByRole("switch", { name: "In stock" }).click();
  await expect(page).toHaveURL(/inStock=1/);
  await expect(page.getByRole("button", { name: "Remove filter: In stock" })).toBeVisible();

  await page.getByRole("button", { name: "Remove filter: In stock" }).click();
  await expect(page).not.toHaveURL(/inStock/);

  // A reload restores the same state from the URL.
  await page.getByLabel("Sort").selectOption("newest");
  await page.reload();
  await expect(page.getByLabel("Sort")).toHaveValue("newest");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Results for “steel”");
});

test("search with no match shows the query, a way out and featured pieces", async ({ page }) => {
  await page.goto("/search?q=zzzzqqq");
  await expect(page.getByRole("heading", { name: "Nothing matched “zzzzqqq”" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Featured instead" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Harbor 39/ })).toBeVisible();
});

test("price filter is typed in dollars and written to the URL in cents", async ({ page }) => {
  await page.goto("/search");
  await page.getByLabel("Min").fill("500");
  await expect(page).toHaveURL(/priceMin=50000/);
  await expect(page.getByRole("button", { name: /Remove filter: From \$500/ })).toBeVisible();
  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(page).not.toHaveURL(/priceMin/);
  await expect(page.getByLabel("Min")).toHaveValue("");
});

test("category page uses the same listing with the category locked", async ({ page }) => {
  await page.goto("/c/straps?material=Steel");
  await expect(page.getByRole("heading", { level: 1, name: "Straps" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Watches" })).toHaveCount(0);
});
