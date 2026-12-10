// Deterministic launch-film capture: paused Playwright clock, one runFor(1000/30) per frame,
// CDP Page.captureScreenshot, CSS/WAAPI animations pinned to the fake clock.
// Usage: node capture.mjs <group> [--probe]   groups: hero | pdp | mobile | buy | account | admin
// Needs the stack on http://localhost:18088 (override with CAPTURE_BASE_URL). Credentials come from env
// (SEED__CUSTOMEREMAIL, SEED__CUSTOMERPASSWORD, SEED__ADMINEMAIL, SEED__ADMINPASSWORD) or the docker-compose.yml defaults.
import { mkdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../..");
const { chromium } = createRequire(path.join(root, "frontend/package.json"))("@playwright/test");
const BASE = process.env.CAPTURE_BASE_URL ?? "http://localhost:18088";
const OUT = process.env.CAPTURE_OUT ?? path.join(here, "../captures");
const FPS = 30;
const PROBE = process.argv.includes("--probe");
const group = process.argv[2];

function composeDefault(key) {
  const txt = readFileSync(path.join(root, "docker-compose.yml"), "utf8");
  const m = txt.match(new RegExp(`${key}:\\s*\\$\\{[A-Z_]+:-([^}]+)\\}`, "i"));
  return m?.[1];
}
const cred = {
  customer: ["customer@varno.test", "change-me-customer-local"],
  staff: ["staff@varno.test", "change-me-staff-local"],
  admin: ["admin@varno.test", "change-me-admin-local"],
  maya: ["maya.ellison@varno.test", "Harbor-light-2026!"],
};

const INIT = `
(() => {
  const tracked = new WeakMap();
  window.__sync = () => {
    const now = performance.now();
    for (const a of document.getAnimations()) {
      let s = tracked.get(a);
      if (s === undefined) { s = now - (Number(a.currentTime) || 0); tracked.set(a, s); try { a.pause(); } catch {} }
      try { a.currentTime = now - s; } catch {}
    }
  };
  const mk = () => {
    const c = document.createElement('div');
    c.id = '__cur';
    c.style.cssText = 'position:fixed;left:0;top:0;width:34px;height:34px;z-index:2147483647;pointer-events:none;display:none;transform:translate(-100px,-100px)';
    c.innerHTML = '<svg viewBox="0 0 24 24" width="34" height="34"><path d="M4 2 L4 19 L8.5 15 L11.5 22 L14.2 20.8 L11.2 14 L17 14 Z" fill="#151B26" stroke="#F2F3F1" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.documentElement.appendChild(c);
    addEventListener('mousemove', (e) => { c.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px)'; }, true);
    window.__cursor = (on) => { c.style.display = on ? 'block' : 'none'; };
    window.__cursor(window.__wantCursor !== false);
const ring = document.createElement('div');    ring.style.cssText = 'position:fixed;left:0;top:0;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;background:rgba(242,243,241,.5);border:2px solid rgba(21,27,38,.55);z-index:2147483647;pointer-events:none;opacity:0;transition:opacity .12s,transform .24s';    document.documentElement.appendChild(ring);    addEventListener('pointerdown', (e) => { if (!window.__tap) return; ring.style.transition = 'none'; ring.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px) scale(.6)'; ring.style.opacity = '1'; void ring.offsetWidth; ring.style.transition = 'opacity .24s,transform .24s'; ring.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px) scale(1)'; setTimeout(() => { ring.style.opacity = '0'; }, 220); }, true);
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', mk); else mk();
})();`;

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Rec {
  constructor(page, ctx) { this.page = page; this.ctx = ctx; this.dir = null; this.n = 0; this.mx = 640; this.my = 360; }
  async init() {
    this.cdp = await this.ctx.newCDPSession(this.page);
    await this.cdp.send("Emulation.setDeviceMetricsOverride", { width: this.vw, height: this.vh, deviceScaleFactor: this.dsf, mobile: false });
    await this.page.clock.install({ time: Date.now() });
    await this.page.clock.pauseAt(Date.now() + 5000);
  }
  async go(url) { await this.page.goto(BASE + url, { waitUntil: "domcontentloaded" }); }
  /** advance the fake clock without capturing (settling work), real network keeps flowing */
  async warm(ms, realMs = 60) { for (let t = 0; t < ms; t += 50) { await this.page.clock.runFor(50); await sleep(realMs / (ms / 50)); } await this.sync(); }
  async sync() { await this.page.evaluate(() => window.__sync?.()); }
  async until(fn, label, timeout = 30000, tick = true) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) { if (await fn()) return; if (tick) await this.page.clock.runFor(16); await sleep(80); }
    throw new Error("timeout waiting for " + label);
  }
  async vis(sel) { return this.page.locator(sel).first().isVisible().catch(() => false); }
  begin(name, frames) {
    this.name = name; this.frames = frames; this.n = 0;
    this.dir = path.join(OUT, name);
    rmSync(this.dir, { recursive: true, force: true }); mkdirSync(this.dir, { recursive: true });
  }
  async frame(real = 0) {
    await this.page.clock.runFor(1000 / FPS);
    await this.sync();
    if (real) await sleep(real);
    if (this.n >= this.frames) { this.over = (this.over ?? 0) + 1; return; }
    const r = await this.cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 90, optimizeForSpeed: true });
    writeFileSync(path.join(this.dir, String(this.n).padStart(5, "0") + ".jpg"), Buffer.from(r.data, "base64"));
    this.n++;
    if (PROBE && this.n >= 6) throw new Error("probe done");
  }
  async hold(n, real = 0) { for (let i = 0; i < n; i++) await this.frame(real); }
  async end() {
    const short = this.frames - this.n;
    console.log(`${this.name}: ${this.n}/${this.frames} frames${short > 0 ? ` (padding ${short} holding last state)` : ""}${this.over ? ` (overran by ${this.over})` : ""}`);
    if (short > 0) await this.hold(short);
    this.over = 0;
  }
  async glide(x, y, n) {
    const x0 = this.mx, y0 = this.my;
    for (let i = 1; i <= n; i++) { const k = ease(i / n); await this.page.mouse.move(x0 + (x - x0) * k, y0 + (y - y0) * k); await this.frame(); }
    this.mx = x; this.my = y;
  }
  async center(loc) { const b = await loc.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; }
  async glideTo(loc, n = 24, dx = 0, dy = 0) { await loc.scrollIntoViewIfNeeded().catch(() => {}); const [x, y] = await this.center(loc); await this.glide(x + dx, y + dy, n); }
  async click(loc, n = 24, settle = 160) {
    await this.glideTo(loc, n); await this.hold(4);
    await this.page.mouse.down(); await this.frame(); await this.page.mouse.up(); await sleep(settle);
  }
  async type(loc, text, perFrame = 2) {
    await this.glideTo(loc, 14); await this.page.mouse.down(); await this.page.mouse.up(); await sleep(60);
    for (let i = 0; i < text.length; i += perFrame) { await this.page.keyboard.type(text.slice(i, i + perFrame)); await this.frame(); }
  }
  async drag(dx, dy, n, from) {
    const [x0, y0] = from ?? [this.mx, this.my];
    await this.glide(x0, y0, 10);
    await this.page.mouse.down();
    for (let i = 1; i <= n; i++) { const k = ease(i / n); await this.page.mouse.move(x0 + dx * k, y0 + dy * k); await this.frame(); }
    await this.page.mouse.up(); this.mx = x0 + dx; this.my = y0 + dy;
  }
  /** eased scroll of the page's scroll container; selector null = by 340px (low stock list) */
  async scrollTo(sel, n) {
    const info = await this.page.evaluate((sel) => {
      const el = [...document.querySelectorAll("*")].find((e) => e.scrollHeight > e.clientHeight + 50 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)) ?? document.scrollingElement;
      window.__scrollEl = el;
      const target = sel ? Math.max(0, document.querySelector(sel).getBoundingClientRect().top + el.scrollTop - 110) : el.scrollTop + 340;
      return { from: el.scrollTop, to: Math.min(target, el.scrollHeight - el.clientHeight) };
    }, sel);
    for (let i = 1; i <= n; i++) { const y = info.from + (info.to - info.from) * ease(i / n); await this.page.evaluate((v) => window.__scrollEl.scrollTo(0, v), y); await this.frame(15); }
  }
  async cursor(on) { await this.page.evaluate((v) => { window.__wantCursor = v; window.__cursor?.(v); }, on); }
  async stageReady() { await this.until(() => this.vis(".stage canvas"), "3D stage canvas"); await this.until(() => this.page.evaluate(() => !!document.querySelector(".stage--ready")), "stage ready"); await this.warm(600); }
}

const launch = () => chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl"] });
async function session(browser, { w, h, dsf = 2, user, cursor = true, tap = false }) {
  let storage;
  if (user) {
    const c0 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const p0 = await c0.newPage();
    await p0.goto(BASE + "/signin");
    await p0.getByLabel("Email").fill(cred[user][0]);
    await p0.getByLabel("Password").fill(cred[user][1]);
    await p0.getByRole("button", { name: /sign in/i }).click();
    await p0.waitForURL((u) => !u.pathname.startsWith("/signin"), { timeout: 20000 });
    storage = await c0.storageState();
    await c0.close();
  }
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dsf, storageState: storage, reducedMotion: "no-preference" });
  await ctx.addInitScript(`window.__wantCursor = ${cursor}; window.__tap = ${tap};`);
  await ctx.addInitScript(INIT);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.error("page error:", e.message));
  const rec = new Rec(page, ctx); rec.vw = w; rec.vh = h; rec.dsf = dsf;
  await rec.init();
  return rec;
}


// Frame budgets are the scene lengths in SCRIPT.md at 30 fps (plus a few frames of margin for the cut).
const groups = {
  // scene 1 (3 s): macro of the home hero, the exploded watch snaps together in under a second, seconds hand sweeps
  async hero(b) {
    const r = await session(b, { w: 1280, h: 720, cursor: false });
    await r.go("/");
    await r.until(() => r.page.evaluate(() => !!document.querySelector(".herostage__frame--live")), "hero live");
    await r.warm(500, 400);
    const total = Math.round(720 * 1.2);
    r.begin("c01", 110);
    await r.hold(6, 5);
    for (let i = 1; i <= 24; i++) {
      await r.page.evaluate((v) => window.scrollTo(0, v), total * ease(i / 24));
      await sleep(25); await r.frame(10);
    }
    await r.hold(80, 5);
    await r.end();
  },
  // scene 2 (5 s) + scene 3 (7 s): the product stage rotating under the cursor, then finish / dial / strap
  async pdp(b) {
    const r = await session(b, { w: 1280, h: 720 });
    await r.go("/p/harbor-39");
    await r.until(() => r.vis(".pdp__price"), "pdp");
    await r.stageReady();
    r.begin("c02", 160);
    const stage = r.page.locator(".stage").first();
    const [sx, sy] = await r.center(stage);
    await r.page.mouse.move(sx - 60, sy); r.mx = sx - 60; r.my = sy;
    await r.hold(6, 5);
    await r.drag(200, 10, 60);
    await r.hold(10);
    await r.drag(-140, -6, 44, [sx + 80, sy]);
    await r.hold(10);
    for (let i = 0; i < 6; i++) { await r.page.mouse.wheel(0, -120); await r.hold(5, 8); }
    await r.hold(10);
    await r.end();
    r.begin("c03", 220);
    await r.hold(8, 5);
    const finish = r.page.locator("[aria-labelledby='opt-finish'] [role=radio]");
    await r.click(finish.nth(1), 22); await r.hold(34, 20);
    const dial = r.page.locator("[aria-labelledby='opt-dial'] [role=radio]");
    await r.click(dial.nth(1), 26); await r.hold(34, 20);
    const strap = r.page.getByLabel("Strap", { exact: true });
    await r.glideTo(strap, 24); await r.hold(4);
    const opts = await strap.locator("option").count();
    await strap.selectOption({ index: opts - 1 }); await sleep(200);
    await r.hold(60, 20);
    await r.end();
  },
  // scene 4 (7 s): collections index, then a story page scrolling
  async collections(b) {
    const r = await session(b, { w: 1280, h: 720 });
    await r.go("/collections");
    await r.until(() => r.vis("a:has-text('Explore')"), "collections");
    await r.warm(600, 300);
    r.begin("c04", 220);
    await r.page.mouse.move(900, 500); r.mx = 900; r.my = 500;
    await r.hold(36, 10);
    await r.scrollTo(null, 28);
    await r.hold(10);
    await r.click(r.page.locator("a:has-text('Explore')").first(), 26, 300);
    await r.until(() => r.vis(".cpage__products"), "story page", 30000);
    await r.warm(500, 300);
    await r.hold(20, 10);
    await r.scrollTo(".cpage__products", 70);
    await r.hold(20, 10);
    await r.end();
  },
  // scene 5 (6 s): the compare tray filling to three, then the table with "Show only differences"
  async compare(b) {
    const r = await session(b, { w: 1280, h: 720 });
    await r.go("/c/watches");
    await r.until(() => r.vis("a[href='/p/harbor-39']"), "listing");
    await r.warm(600, 300);
    r.begin("c05", 190);
    await r.page.mouse.move(700, 300); r.mx = 700; r.my = 300;
    await r.hold(8, 10);
    for (const n of ["Harbor 39", "Meridian GMT", "Tidewater 200"]) {
      await r.click(r.page.getByRole("button", { name: `Compare ${n}` }), 16, 250);
      await r.hold(6, 15);
    }
    const open = r.page.getByRole("link", { name: /^Compare \(3\)/ });
    await r.until(() => open.isVisible(), "tray link");
    await r.hold(6, 10);
    await r.click(open, 16, 400);
    await r.until(() => r.vis(".cmp__scroll"), "compare table");
    await r.warm(500, 300);
    await r.hold(20, 10);
    await r.click(r.page.getByRole("switch", { name: /Show only differences/ }), 18, 250);
    await r.hold(30, 15);
    await r.end();
  },
  // scene 6 (5 s): strap guide, then the "Fits this watch" rail on a product page
  async straps(b) {
    const r = await session(b, { w: 1280, h: 720 });
    await r.go("/guide/straps-and-sizing");
    await r.until(() => r.vis("#g-lug"), "guide");
    await r.warm(500, 300);
    r.begin("c06", 160);
    await r.page.mouse.move(900, 400); r.mx = 900; r.my = 400;
    await r.hold(30, 10);
    await r.scrollTo("#g-fit", 34);
    await r.hold(14, 10);
    await r.go("/p/harbor-39");
    await r.until(() => r.vis(".pdp__price"), "pdp");
    await r.warm(400, 300);
    await r.page.mouse.move(900, 400);
    const rail = r.page.getByRole("heading", { name: "Fits this watch" });
    await r.until(() => rail.isVisible(), "fits rail");
    await r.page.evaluate(() => { [...document.querySelectorAll("h2")].find((e) => e.textContent === "Fits this watch").id = "fitsrail"; });
    await r.scrollTo("#fitsrail", 28);
    await r.hold(8, 10);
    await r.glideTo(r.page.locator("section:has(h2:has-text('Fits this watch')) a").first(), 22);
    await r.hold(14, 10);
    await r.end();
  },
  // scene 7 (8 s), phone 390 wide, signed in as the demo shopper: heart a watch, add to cart, checkout with the default address, test card
  async phone(b) {
    const r = await session(b, { w: 390, h: 844, user: "maya", cursor: false, tap: true });
    const tap = async (loc, settle = 160) => {
      await loc.scrollIntoViewIfNeeded().catch(() => {});
      const [x, y] = await r.center(loc);
      await r.page.mouse.move(x, y); await r.hold(2);
      await r.page.mouse.down(); await r.frame(); await r.page.mouse.up(); await sleep(settle);
    };
    const PS = process.env.PHONE_SLUG ?? "harbor-39", PN = process.env.PHONE_NAME ?? "Harbor 39";
    await r.go("/p/" + PS);
    await r.until(() => r.vis(".pdp__price"), "pdp");
    await r.stageReady();
    r.begin("c07", 250);
    await r.hold(6, 5);
    await r.scrollTo(".pdp__cta", 16);
    await r.hold(4, 10);
    await tap(r.page.getByRole("button", { name: `Save ${PN} to wishlist` }), 250);
    await r.hold(16, 20);
    await tap(r.page.locator(".pdp__cta").getByRole("button", { name: "Add to cart" }), 300);
    const dlg = r.page.getByRole("dialog", { name: "Your cart" });
    await r.until(() => dlg.isVisible(), "cart drawer");
    await r.hold(30, 25);
    await tap(dlg.getByRole("link", { name: "Checkout" }), 300);
    await r.until(() => r.vis("h1:has-text('Checkout')"), "checkout page");
    await r.warm(400, 300);
    await r.hold(14, 15);
    await r.scrollTo(null, 22);
    await tap(r.page.locator("label.radio").first(), 100);
    await r.hold(6, 10);
    await r.page.clock.setSystemTime(Date.now());
    await tap(r.page.getByRole("button", { name: "Continue to payment" }), 600);
    await r.until(() => r.page.getByLabel("Card number").isVisible(), "card field");
    await r.hold(10, 20);
    await r.page.getByLabel("Card number").focus();
    for (const part of ["4242", "4242", "4242", "4242"]) { await r.page.keyboard.type(part); await r.frame(); await r.frame(); }
    await r.hold(8, 10);
    await tap(r.page.getByRole("button", { name: /^Pay/ }), 200);
    for (let i = 0; i < 70 && !r.page.url().includes("/confirmation/"); i++) await r.frame(60);
    await r.until(() => r.vis("h1:has-text('Thank you')"), "confirmation", 40000);
    await r.hold(30, 15);
    await r.end();
    console.log("ORDER", r.page.url());
  },
  // scene 8 (8 s): the customer's order timeline with the live step, then the shipped email in the inbox
  async track(b) {
    const r = await session(b, { w: 1280, h: 800, user: "maya" });
    await r.go("/orders/VR-100045");
    await r.until(() => r.vis("text=In transit"), "timeline");
    await r.warm(600, 300);
    r.begin("c08a", 125);
    await r.page.mouse.move(900, 400); r.mx = 900; r.my = 400;
    await r.hold(30, 10);
    await r.scrollTo(null, 50);
    await r.hold(45, 10);
    await r.end();
    await r.page.goto("http://localhost:18025/");
    await r.until(() => r.vis("text=has shipped"), "mailpit list");
    await r.warm(500, 300);
    r.begin("c08b", 125);
    await r.page.mouse.move(700, 300); r.mx = 700; r.my = 300;
    await r.hold(26, 10);
    await r.click(r.page.locator("a.message, .message").filter({ hasText: "Order VR-100045 has shipped" }).first(), 26, 400);
    await r.hold(70, 30);
    await r.end();
  },
  // scene 9 (6 s): return request, three steps
  async returns(b) {
    const r = await session(b, { w: 1280, h: 800, user: "maya" });
    await r.go(`/orders/${process.env.RETURN_ORDER ?? "VR-100044"}/return`);
    await r.until(() => r.vis("h1:has-text('Return items')"), "return page");
    await r.warm(600, 300);
    r.begin("c09", 190);
    await r.page.mouse.move(900, 300); r.mx = 900; r.my = 300;
    await r.hold(14, 10);
    await r.click(r.page.getByRole("button", { name: `Return more ${process.env.RETURN_ITEM ?? "Meridian GMT"}` }), 20, 200);
    await r.hold(10, 15);
    await r.scrollTo(null, 20);
    const reason = r.page.getByLabel("Reason");
    await r.glideTo(reason, 18); await r.hold(4);
    await reason.selectOption({ label: "Wrong size or fit" }); await sleep(150);
    await r.hold(14, 15);
    await r.scrollTo(null, 26);
    await r.click(r.page.getByRole("button", { name: "Submit return request" }), 18, 300);
    await r.until(() => r.vis("text=Return requested"), "return confirmation", 30000);
    await r.page.evaluate(() => (document.scrollingElement ?? document.documentElement).scrollTo(0, 0));
    await r.warm(300, 100);
    await r.hold(40, 25);
    await r.end();
  },
  // scene 10 (6 s): account area, preferences switches, "Sign out everywhere"
  async account(b) {
    const r = await session(b, { w: 1280, h: 800, user: "maya" });
    await r.go("/account");
    await r.until(() => r.vis("h1:has-text('Hello')"), "account");
    await r.warm(600, 300);
    r.begin("c10", 190);
    await r.page.mouse.move(900, 500); r.mx = 900; r.my = 500;
    await r.hold(18, 10);
    await r.click(r.page.getByRole("link", { name: "Addresses" }).first(), 14, 300);
    await r.hold(20, 15);
    await r.click(r.page.getByRole("link", { name: "Preferences" }).first(), 12, 300);
    await r.hold(6, 15);
    await r.click(r.page.getByRole("switch", { name: /New arrivals/ }), 14, 250);
    await r.hold(10, 15);
    await r.click(r.page.getByRole("link", { name: "Security" }).first(), 12, 300);
    await r.hold(6, 15);
    await r.click(r.page.getByRole("button", { name: "Sign out" }).nth(1), 16, 300);
    await r.hold(30, 20);
    await r.end();
  },
  // scene 11 (9 s): admin as staff, analytics range switch 30 days to 12 months, revenue line drawing in, top products
  async analytics(b) {
    const r = await session(b, { w: 1280, h: 800, user: "staff" });
    await r.page.goto(BASE + "/admin/analytics", { waitUntil: "domcontentloaded" });
    r.begin("c11", 285);
    await r.page.mouse.move(900, 300); r.mx = 900; r.my = 300;
    await r.hold(60, 40);
    await r.hold(30, 10);
    await r.click(r.page.getByRole("button", { name: "12 months" }), 26, 400);
    await r.hold(50, 40);
    await r.scrollTo("#an-top", 56);
    await r.hold(40, 15);
    await r.end();
  },
  // scene 12 (burst, five short shots): upload a product image, build a collection, ship an order with tracking (staff)
  async burst(b) {
    const r = await session(b, { w: 1280, h: 800, user: "staff" });
    const ship = process.env.SHIP_ORDER ?? "VR-100046";
    const list = await (await fetch(BASE + "/api/v1/products/dock-single-case")).json();
    const sample = path.join(OUT, "upload-sample.webp");
    mkdirSync(OUT, { recursive: true });
    writeFileSync(sample, Buffer.from(await (await fetch(BASE + "/renders/dock-case-olive.webp")).arrayBuffer()));
    // shot a: image upload
    await r.go("/admin/products/" + list.id);
    await r.until(() => r.vis("[aria-label='Image upload']"), "media section");
    await r.page.evaluate(() => {
      const el = document.querySelector("[aria-label='Image upload']");
      el.scrollIntoView({ block: "start" });
      let p = el.parentElement;
      while (p && !(p.scrollHeight > p.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(p).overflowY))) p = p.parentElement;
      (p ?? document.scrollingElement).scrollBy(0, -150);
    });
    await r.warm(400, 300);
    r.begin("c12a", 42);
    await r.page.mouse.move(640, 300); r.mx = 640; r.my = 300;
    await r.hold(4, 10);
    await r.glideTo(r.page.getByRole("button", { name: "Choose files" }), 10);
    await r.hold(2);
    await r.page.locator("input[type=file]").setInputFiles(sample);
    await r.hold(26, 80);
    await r.end();
    // shot b: a new collection
    await r.go("/admin/collections/new");
    await r.until(() => r.vis("text=New collection"), "collection editor");
    await r.warm(400, 300);
    r.begin("c12b", 42);
    await r.type(r.page.getByLabel("Title", { exact: true }), "Weekend carry", 2);
    await r.type(r.page.getByLabel("Dek"), "Cases and leather for short trips.", 6);
    await r.hold(30);
    await r.end();
    // shot c: curate its products
    await r.page.evaluate(() => document.querySelector("#col-products").scrollIntoView({ block: "start" }));
    await r.warm(500, 400);
    r.begin("c12c", 62);
    await r.hold(4, 10);
    await r.click(r.page.getByRole("button", { name: "Add Dock Single Case" }), 14, 250);
    await r.hold(10, 10);
    await r.click(r.page.getByRole("button", { name: "Add Tern Card Holder" }), 10, 250);
    await r.hold(30, 10);
    await r.end();
  },
  async burst2(b) {
    const r = await session(b, { w: 1280, h: 800, user: "staff" });
    const ship = process.env.SHIP_ORDER ?? "VR-100046";
    // shot d: pack the order
    await r.go("/admin/orders");
    await r.until(() => r.vis("input[placeholder='Order number or email']"), "orders list");
    await r.page.getByPlaceholder("Order number or email").fill(ship);
    await r.warm(300, 200);
    await r.page.getByRole("link", { name: ship }).first().click();
    await r.until(() => r.vis("button:has-text('Mark as packed')"), "order detail");
    await r.warm(400, 300);
    r.begin("c12d", 40);
    await r.page.mouse.move(700, 250); r.mx = 700; r.my = 250;
    await r.hold(6, 10);
    await r.click(r.page.getByRole("button", { name: "Mark as packed" }), 16, 600);
    await r.hold(26, 30);
    await r.end();
    // shot e: ship with tracking
    await r.until(() => r.vis("form[aria-label='Ship order']"), "ship form");
    await r.page.evaluate(() => document.querySelector("form[aria-label='Ship order']").scrollIntoView({ block: "center" }));
    await r.warm(400, 300);
    r.begin("c12e", 46);
    await r.type(r.page.getByLabel("Tracking number"), "1Z999AA10246813579", 4);
    await r.click(r.page.getByRole("button", { name: "Ship order" }), 12, 500);
    await r.hold(30, 30);
    await r.end();
  },
  // scene 13 (4 s): admin refund dialog, then the audit log row
  async refund(b) {
    const r = await session(b, { w: 1280, h: 800, user: "admin" });
    await r.go("/admin/orders");
    await r.until(() => r.vis("input[placeholder='Order number or email']"), "orders list");
    await r.page.getByPlaceholder("Order number or email").fill(process.env.REFUND_ORDER ?? "VR-100044");
    await r.warm(300, 200);
    await r.page.getByRole("link", { name: process.env.REFUND_ORDER ?? "VR-100044" }).first().click();
    await r.until(() => r.vis("button:has-text('Refund')"), "order detail");
    await r.warm(500, 300);
    r.begin("c13", 125);
    await r.page.mouse.move(900, 300); r.mx = 900; r.my = 300;
    await r.hold(6, 10);
    await r.click(r.page.getByRole("button", { name: "Refund", exact: true }), 16, 400);
    const dlg = r.page.getByRole("dialog");
    await r.until(() => dlg.isVisible(), "refund dialog");
    await r.hold(8, 20);
    await r.glideTo(dlg.getByLabel("Amount (USD)"), 12);
    await dlg.getByLabel("Amount (USD)").fill(process.env.REFUND_AMOUNT ?? "1450.00");
    await r.hold(6, 10);
    await r.glideTo(dlg.getByLabel("Reason"), 10);
    await dlg.getByLabel("Reason").fill("Return approved, wrong size.");
    await r.hold(4, 10);
    await dlg.getByLabel("Link a return").selectOption({ index: 1 });
    await r.hold(8, 15);
    console.log("DLG", (await dlg.innerText()).replace(/\n+/g, " | ").slice(0, 700));
    await r.click(dlg.getByRole("button", { name: /^Refund \$/ }), 14, 500);
    await r.hold(14, 40);
    await r.page.goto(BASE + "/admin/audit", { waitUntil: "domcontentloaded" });
    await r.until(() => r.vis("text=Refund"), "audit row");
    await r.warm(500, 300);
    await r.hold(40, 15);
    await r.end();
  },
};

const browser = await launch();
try { await groups[group](browser); } catch (e) { console.error(e.message); process.exitCode = PROBE && /probe done/.test(e.message) ? 0 : 1; }
await browser.close();
