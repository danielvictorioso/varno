// Deterministic launch-film capture: paused Playwright clock, one runFor(1000/30) per frame,
// CDP Page.captureScreenshot, CSS/WAAPI animations pinned to the fake clock.
// Usage: node capture.mjs <group> [--probe]   groups: hero | pdp | mobile | buy | account | admin
// Needs the stack on http://localhost:8088 (override with CAPTURE_BASE_URL). Credentials come from env
// (SEED__CUSTOMEREMAIL, SEED__CUSTOMERPASSWORD, SEED__ADMINEMAIL, SEED__ADMINPASSWORD) or the docker-compose.yml defaults.
import { mkdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../..");
const { chromium } = createRequire(path.join(root, "frontend/package.json"))("@playwright/test");
const BASE = process.env.CAPTURE_BASE_URL ?? "http://localhost:8088";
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
  customer: [process.env.SEED__CUSTOMEREMAIL ?? composeDefault("Seed__CustomerEmail"), process.env.SEED__CUSTOMERPASSWORD ?? composeDefault("Seed__CustomerPassword")],
  admin: [process.env.SEED__ADMINEMAIL ?? composeDefault("Seed__AdminEmail"), process.env.SEED__ADMINPASSWORD ?? composeDefault("Seed__AdminPassword")],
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
    c.style.cssText = 'position:fixed;left:0;top:0;width:28px;height:28px;z-index:2147483647;pointer-events:none;display:none;transform:translate(-100px,-100px)';
    c.innerHTML = '<svg viewBox="0 0 24 24" width="28" height="28"><path d="M4 2 L4 19 L8.5 15 L11.5 22 L14.2 20.8 L11.2 14 L17 14 Z" fill="#151B26" stroke="#F2F3F1" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.documentElement.appendChild(c);
    addEventListener('mousemove', (e) => { c.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px)'; }, true);
    window.__cursor = (on) => { c.style.display = on ? 'block' : 'none'; };
    window.__cursor(window.__wantCursor !== false);
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', mk); else mk();
})();`;

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Rec {
  constructor(page, ctx) { this.page = page; this.ctx = ctx; this.dir = null; this.n = 0; this.mx = 640; this.my = 360; }
  async init() {
    this.cdp = await this.ctx.newCDPSession(this.page);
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
    const r = await this.cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 92, optimizeForSpeed: true });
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
async function session(browser, { w, h, dsf, user, cursor = true }) {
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
  await ctx.addInitScript(`window.__wantCursor = ${cursor};`);
  await ctx.addInitScript(INIT);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.error("page error:", e.message));
  const rec = new Rec(page, ctx);
  await rec.init();
  return rec;
}

const groups = {
  async hero(b) {
    const r = await session(b, { w: 1280, h: 720, dsf: 1.5, cursor: false });
    await r.go("/");
    await r.until(() => r.page.evaluate(() => !!document.querySelector(".herostage__frame--live")), "hero live");
    await r.warm(500, 400);
    const total = Math.round(720 * 1.2);
    const y0 = Math.round(total * 0.22);
    await r.page.evaluate((y) => window.scrollTo(0, y), y0);
    await r.warm(1200, 300);
    r.begin("b01", 120);
    for (let i = 0; i < 105; i++) {
      const y = y0 + (total - y0) * ease(i / 104);
      await r.page.evaluate((v) => window.scrollTo(0, v), y);
      await sleep(25); await r.frame(10);
    }
    await r.end();
    r.begin("b02", 150);
    await r.hold(150, 5);
    await r.end();
  },
  async pdp(b) {
    const r = await session(b, { w: 1280, h: 720, dsf: 1.5 });
    await r.go("/c/watches");
    await r.until(() => r.vis("a[href='/p/harbor-39']"), "watch grid");
    await r.page.mouse.move(900, 600); r.mx = 900; r.my = 600;
    r.begin("b03", 120);
    await r.hold(40, 10);
    const card = r.page.locator("a[href='/p/harbor-39']").first();
    await r.glideTo(card, 36);
    await r.hold(40);
    await r.page.mouse.down(); await r.frame(); await r.page.mouse.up(); await sleep(200);
    await r.end();
    await r.until(() => r.vis(".pdp__price"), "pdp");
    await r.stageReady();
    r.begin("b04", 270);
    await r.hold(10, 5);
    const finish = r.page.locator("[aria-labelledby='opt-finish'] [role=radio]");
    await r.click(finish.nth(1), 24); await r.hold(52, 20);
    const dial = r.page.locator("[aria-labelledby='opt-dial'] [role=radio]");
    await r.click(dial.nth(1), 30); await r.hold(52, 20);
    const strap = r.page.getByLabel("Strap");
    await r.glideTo(strap, 30); await r.hold(6);
    const opts = await strap.locator("option").count();
    await strap.selectOption({ index: opts - 1 }); await sleep(200);
    await r.hold(56, 20);
    await r.end();
    r.begin("b05", 210);
    const stage = r.page.locator(".stage").first();
    const [sx, sy] = await r.center(stage);
    await r.glide(sx - 60, sy, 20);
    await r.drag(180, 10, 55);
    await r.hold(12);
    await r.drag(-120, -6, 40, [sx + 60, sy]);
    await r.hold(10);
    for (let i = 0; i < 6; i++) { await r.page.mouse.wheel(0, -120); await r.hold(7, 8); }
    await r.hold(14);
    await r.end();
  },
  async mobile(b) {
    const r = await session(b, { w: 360, h: 780, dsf: 3, cursor: false });
    await r.go("/p/harbor-39");
    await r.until(() => r.vis(".pdp__price"), "pdp");
    await r.stageReady();
    r.begin("b06", 150);
    await r.hold(30, 10);
    const stage = r.page.locator(".stage").first();
    const [sx, sy] = await r.center(stage);
    await r.glide(sx - 90, sy, 1);
    await r.drag(110, 6, 40);
    await r.hold(20, 10);
    await r.drag(-50, -4, 30, [sx + 20, sy]);
    await r.hold(20, 10);
    await r.end();
  },
  async buy(b) {
    const r = await session(b, { w: 1280, h: 720, dsf: 1.5, user: "customer" });
    await r.go("/p/harbor-39");
    await r.until(() => r.vis(".pdp__price"), "pdp");
    await r.stageReady();
    // beat 7
    r.begin("b07", 240);
    await r.hold(6, 5);
    const add = r.page.locator(".pdp__cta").getByRole("button", { name: "Add to cart" });
    await r.click(add, 24, 300);
    await r.hold(60, 25);
    const dlg = r.page.getByRole("dialog", { name: "Your cart" });
    await r.until(() => dlg.isVisible(), "cart drawer");
    await r.click(dlg.getByRole("button", { name: "Increase quantity" }), 20, 400);
    await r.hold(30, 25);
    await r.page.keyboard.press("Escape"); await sleep(150);
    await r.hold(12, 10);
    await r.click(r.page.getByRole("button", { name: /^Cart,/ }), 20, 250);
    await r.hold(60, 20);
    await r.end();
    // beat 8
    await r.click(dlg.getByRole("link", { name: "Checkout" }), 20, 300);
    await r.until(() => r.vis("h1:has-text('Checkout')"), "checkout page");
    r.begin("b08", 240);
    await r.hold(10, 10);
    const f = (l, exact) => r.page.getByLabel(l, { exact: !!exact });
    await r.type(f("Full name"), "Alex Morgan", 2);
    await r.type(f("Address", true), "18 Harbor Lane", 2);
    await r.type(f("City"), "Portland", 2);
    await r.type(f("State or region"), "OR", 2);
    await r.type(f("Postal code"), "97201", 2);
    const std = r.page.locator("label.radio").first();
    await r.click(std, 20, 100);
    const cont = r.page.getByRole("button", { name: "Continue to payment" });
    await r.glideTo(cont, 22); await r.hold(4);
    await r.page.clock.setSystemTime(Date.now());
    await r.page.mouse.down(); await r.frame(); await r.page.mouse.up(); await sleep(600);
    await r.until(() => r.page.getByRole("timer").isVisible(), "reservation timer");
    await r.hold(90, 20);
    await r.end();
    // beat 9
    r.begin("b09", 120);
    await r.hold(12, 10);
    await r.type(r.page.getByLabel("Card number"), "4242424242424242", 1);
    await r.hold(36, 10);
    const pay = r.page.getByRole("button", { name: /^Pay/ });
    await r.click(pay, 18, 200);
    for (let i = 0; i < 70 && !r.page.url().includes("/confirmation/"); i++) await r.frame(60);
    console.log("b09 cut at frame", r.n, r.page.url());
    await r.end();
    // beat 10
    await r.until(() => r.vis("h1:has-text('Thank you')"), "confirmation", 40000);
    r.begin("b10", 120);
    await r.hold(120, 15);
    await r.end();
    console.log("ORDER", r.page.url());
    writeFileSync(path.join(OUT, "order.json"), JSON.stringify({ url: r.page.url() }));
  },
  async account(b) {
    const r = await session(b, { w: 1280, h: 720, dsf: 1.5, user: "customer" });
    await r.go("/account/orders");
    await r.until(() => r.vis("a[href^='/orders/VR-']"), "orders list");
    r.begin("b11", 150);
    await r.hold(30, 10);
    await r.click(r.page.locator("a[href^='/orders/VR-']").first(), 36, 300);
    await r.until(() => r.vis("h2:has-text('Timeline')"), "timeline");
    await r.hold(60, 20);
    await r.end();
  },
  async admin(b) {
    const r = await session(b, { w: 1280, h: 720, dsf: 1.5, user: "admin" });
    await r.go("/admin");
    await r.until(() => r.vis("#rev-h"), "admin summary");
    await r.until(() => r.page.evaluate(() => !document.querySelector("[aria-label='Loading summary']")), "summary loaded");
    r.begin("b12", 90);
    await r.hold(45, 20);
    await r.scrollTo(null, 40);
    await r.end();
    const list = await (await fetch(BASE + "/api/v1/products/harbor-39")).json();
    await r.go("/admin/products/" + list.id);
    await r.until(() => r.vis(".adm-preview canvas"), "editor preview");
    await r.warm(800, 500);
    r.begin("b12e", 60);
    await r.hold(8, 20);
    await r.scrollTo(".adm-preview", 24);
    await r.end();
  },
};

const browser = await launch();
try { await groups[group](browser); } catch (e) { console.error(e.message); process.exitCode = PROBE && /probe done/.test(e.message) ? 0 : 1; }
await browser.close();
