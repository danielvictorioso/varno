import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("shell shows the wordmark and the catalog", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("banner").getByText("Varno")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Time, measured precisely." })).toBeVisible();
});

test("buy loop: browse, add to cart, register, checkout with a decline then a paid card, confirmation, orders", async ({ page }) => {
  const email = `e2e-${randomUUID()}@example.com`;
  await page.goto("/c/watches");
  await page.getByRole("link", { name: /Harbor 39/ }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Harbor 39" })).toBeVisible();

  // Switch a variant and see the price and swatch state follow.
  await page.getByRole("radio", { name: "Black PVD" }).first().click();
  await expect(page.locator(".pdp__price")).toContainText("$960");

  await page.locator(".pdp__cta").getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByRole("button", { name: /Cart, 1 item/ })).toBeVisible();

  // Adding opens the cart drawer on its own, with the new line in it.
  await expect(page.getByRole("dialog", { name: "Your cart" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Your cart" }).getByText("Harbor 39")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.goto("/register?next=/checkout");
  await page.getByLabel("Name").fill("E2E Shopper");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("Correct-Horse-9-Battery");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Checkout" })).toBeVisible();

  await page.getByLabel("Full name").fill("E2E Shopper");
  await page.getByLabel("Address", { exact: true }).fill("1 Test Street");
  await page.getByLabel("City").fill("Portland");
  await page.getByLabel("State or region").fill("OR");
  await page.getByLabel("Postal code").fill("97201");
  await page.getByRole("button", { name: "Continue to payment" }).click();

  await expect(page.getByRole("timer")).toBeVisible();
  await page.getByLabel("Card number").fill("4000000000000002");
  await page.getByRole("button", { name: /^Pay/ }).click();
  await expect(page.getByText("Your card was declined")).toBeVisible();

  await page.getByLabel("Card number").fill("4242424242424242");
  await page.getByRole("button", { name: /^Pay/ }).click();
  await expect(page.getByRole("heading", { name: "Thank you for your order" })).toBeVisible({ timeout: 25000 });

  await page.goto("/account/orders");
  await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();
  await page.getByRole("link", { name: /VR-/ }).first().click();
  await expect(page.getByRole("heading", { name: "Timeline" })).toBeVisible();
});

test("unknown product shows the not-found state", async ({ page }) => {
  await page.goto("/p/not-a-real-watch");
  await expect(page.getByRole("heading", { name: "We couldn't find that product" })).toBeVisible();
});
