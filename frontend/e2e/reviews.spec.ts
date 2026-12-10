import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

test("anonymous visitors are asked to sign in and return to the product", async ({ page }) => {
  await page.goto("/p/harbor-39");
  const reviews = page.locator("#reviews");
  await expect(reviews.getByRole("heading", { name: "Reviews" })).toBeVisible();
  await reviews.getByRole("link", { name: "Sign in to write a review" }).click();
  await expect(page).toHaveURL(/\/signin\?next=%2Fp%2Fharbor-39/);
});

async function register(page: Page, email: string) {
  await page.goto("/register?next=/p/harbor-39");
  await page.getByLabel("Name").fill("Review Tester");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("Correct-Horse-9-Battery");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Harbor 39" })).toBeVisible();
}



test("a signed-in non-buyer sees the buyers-only line, a buyer can post and see it", async ({ page }) => {
  // Unique per test run: parallel workers and --repeat-each must never share a title or an email.
  const TITLE = `Easy to live with ${randomUUID().slice(0, 8)}`;
  await register(page, `review-${randomUUID()}@example.com`);
  const reviews = page.locator("#reviews");
  await expect(reviews.getByText("Reviews are open to customers who bought this piece")).toBeVisible();
  await expect(reviews.getByRole("button", { name: "Write a review" })).toHaveCount(0);

  const added = page.waitForResponse((r) => r.url().includes("/cart/items") && r.request().method() === "POST" && r.ok());
  await page.locator(".pdp__cta").getByRole("button", { name: "Add to cart" }).click();
  await added;
  await page.keyboard.press("Escape");
  await page.goto("/checkout");
  await page.getByLabel("Full name").fill("Review Tester");
  await page.getByLabel("Address", { exact: true }).fill("1 Test Street");
  await page.getByLabel("City").fill("Portland");
  await page.getByLabel("State or region").fill("OR");
  await page.getByLabel("Postal code").fill("97201");
  await page.getByRole("button", { name: "Continue to payment" }).click();
  await page.getByLabel("Card number").fill("4242424242424242");
  await page.getByRole("button", { name: /^Pay/ }).click();
  await expect(page.getByRole("heading", { name: "Thank you for your order" })).toBeVisible({ timeout: 25000 });

  await page.goto("/p/harbor-39");
  await reviews.getByRole("button", { name: "Write a review" }).click();
  await reviews.getByRole("button", { name: "Post review" }).click();
  await expect(reviews.getByText("Choose a rating from 1 to 5.")).toBeVisible();
  await expect(reviews.getByText(/Title needs at least 3/)).toBeVisible();

  await reviews.getByRole("radio", { name: "5 stars" }).click();
  await reviews.getByLabel("Title").fill(TITLE);
  await reviews.getByLabel("Review", { exact: true }).fill("Slim, light and the dial reads well in any light. Strap is comfortable.");
  await reviews.getByRole("button", { name: "Post review" }).click();

  await expect(reviews.getByRole("heading", { name: TITLE })).toHaveCount(1);
  await expect(reviews.getByText("You reviewed this piece.")).toBeVisible();
  await expect(reviews.locator(".rsum__avg")).toBeVisible();
  await expect(reviews.locator(".review", { hasText: TITLE })).toBeFocused();
  await expect(page.locator(".pdp__rating")).toBeVisible();
});
