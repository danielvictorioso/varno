// Seeds the isolated QA stack with a plausible fictional shopper through the real UI, so no frame shows the
// seeded "Customer" account. Usage: CAPTURE_BASE_URL=http://localhost:18088 node tools/seed-demo.mjs <step>
// steps: register | orders
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { writeFileSync, readFileSync, existsSync } from "node:fs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../..");
const { chromium } = createRequire(path.join(root, "frontend/package.json"))("@playwright/test");
const BASE = process.env.CAPTURE_BASE_URL ?? "http://localhost:18088";
export const SHOPPER = { name: "Maya Ellison", email: "maya.ellison@varno.test", password: "Harbor-light-2026!" };
const step = process.argv[2];
const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl"] });

async function signIn(page, email, password) {
  await page.goto(BASE + "/signin");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/signin"), { timeout: 20000 });
}

async function order(page, slug) {
  await page.goto(BASE + "/p/" + slug);
  await page.locator(".pdp__cta").getByRole("button", { name: "Add to cart" }).click();
  const dlg = page.getByRole("dialog", { name: "Your cart" });
  await dlg.getByRole("link", { name: "Checkout" }).click();
  await page.getByRole("heading", { name: "Checkout" }).waitFor();
  await page.waitForTimeout(800);
  const cont = page.getByRole("button", { name: "Continue to payment" });
  if (await page.getByLabel("Full name").count()) throw new Error("saved address not picked");
  await page.locator("label.radio").first().click();
  await cont.click();
  await page.getByLabel("Card number").fill("4242424242424242");
  await page.getByRole("button", { name: /^Pay/ }).click();
  await page.waitForURL(/confirmation/, { timeout: 40000 });
  return page.url().split("/").pop();
}

async function fulfil(page, number, tracking, last) {
  await page.goto(BASE + "/admin/orders");
  await page.getByPlaceholder("Order number or email").fill(number);
  await page.getByRole("link", { name: number }).first().click();
  await page.getByRole("button", { name: "Mark as packed" }).click();
  await page.getByRole("button", { name: "Ship order" }).waitFor();
  await page.getByLabel("Tracking number").fill(tracking);
  await page.getByRole("button", { name: "Ship order" }).click();
  await page.getByRole("button", { name: "Add event" }).waitFor();
  if (last === "transit" || last === "delivered") {
    await page.getByLabel("Location").fill("Portland, OR");
    await page.getByRole("button", { name: "Add event" }).click();
    await page.waitForTimeout(800);
  }
  if (last === "delivered") {
    await page.getByLabel("Status", { exact: true }).selectOption("delivered");
    await page.getByRole("button", { name: "Add event" }).click();
    await page.waitForTimeout(800);
  }
}

try {
  if (step === "deliver") {
    const page = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    await signIn(page, "admin@varno.test", "change-me-admin-local");
    await page.goto(BASE + "/admin/orders");
    await page.getByPlaceholder("Order number or email").fill(process.argv[3]);
    await page.getByRole("link", { name: process.argv[3] }).first().click();
    await page.getByRole("button", { name: "Add event" }).waitFor();
    await page.getByLabel("Status", { exact: true }).selectOption("delivered");
    await page.getByRole("button", { name: "Add event" }).click();
    await page.waitForTimeout(1200);
    console.log("delivered", process.argv[3]);
  } else if (step === "approve-return") {
    const page = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    await signIn(page, "admin@varno.test", "change-me-admin-local");
    await page.goto(BASE + "/admin/returns");
    await page.getByRole("link", { name: /^RT-/ }).first().click();
    await page.getByRole("button", { name: "Approve", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Approve", exact: true }).click();
    await page.waitForTimeout(1200);
    console.log("approved", await page.locator("main").innerText().then((t) => t.replace(/\n+/g, " | ").slice(0, 300)));
  } else if (step === "fulfil") {
    const page = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    await signIn(page, "admin@varno.test", "change-me-admin-local");
    const [, , , number, tracking, last] = process.argv;
    await fulfil(page, number, tracking, last);
    console.log("fulfilled", number, await page.locator("main").innerText().then((t) => t.replace(/\n+/g, " | ").slice(0, 500)));
  } else if (step === "register") {
    const page = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    await page.goto(BASE + "/register");
    await page.getByLabel("Name").fill(SHOPPER.name);
    await page.getByLabel("Email").fill(SHOPPER.email);
    await page.getByLabel("Password").fill(SHOPPER.password);
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/register"), { timeout: 20000 });
    await page.goto(BASE + "/account/addresses");
    await page.getByRole("button", { name: /add (an )?address/i }).first().click();
    const f = (l, exact) => page.getByLabel(l, { exact: !!exact });
    await f("Label (optional)").fill("Home");
    await f("Full name").fill(SHOPPER.name);
    await f("Address", true).fill("18 Harbor Lane");
    await f("City").fill("Portland");
    await f("State or region").fill("OR");
    await f("Postal code").fill("97201");
    await page.getByRole("button", { name: "Add address" }).last().click();
    await page.waitForTimeout(1500);
    console.log("registered", await page.locator("main").innerText().then((t) => t.slice(0, 300).replace(/\n+/g, " | ")));
  } else if (step === "orders") {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await signIn(page, SHOPPER.email, SHOPPER.password);
    const nums = [];
    for (const slug of process.argv.slice(3)) nums.push(await order(page, slug));
    console.log("ORDERS", nums.join(","));
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
await b.close();
