import { expect, test } from "@playwright/test";

test("shell shows the wordmark", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Varno").first()).toBeVisible();
});
