// Runs every capture group against the isolated QA stack: stateless groups three at a time, then the stateful chain
// (phone order -> deliver + return -> approve -> admin burst -> ship -> refund) in order. Usage: node tools/capture-all.mjs
// Assumes the demo shopper and her first orders exist (tools/seed-demo.mjs register / orders / fulfil).
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const env = { ...process.env, CAPTURE_BASE_URL: process.env.CAPTURE_BASE_URL ?? "http://localhost:18088" };
const run = (script, args, extra = {}) => new Promise((res) => {
  const p = spawn("node", [path.join(here, script), ...args], { env: { ...env, ...extra } });
  let out = "";
  p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d));
  p.on("close", (code) => { console.log(`[${args.join(" ")}] exit ${code}\n${out.trim().split("\n").slice(-4).join("\n")}`); res(out); });
});
const pool = async (jobs, n) => { const q = [...jobs]; await Promise.all(Array.from({ length: n }, async () => { while (q.length) await run("capture.mjs", [q.shift()]); })); };

await pool(["hero", "pdp", "collections", "compare", "straps", "track", "account", "analytics"], 3);
const out = await run("capture.mjs", ["phone"], { PHONE_SLUG: "plume-open-40", PHONE_NAME: "Plume Open 40" });
const order = /confirmation\/(VR-\d+)/.exec(out)?.[1];
console.log("phone order", order);
const RET = process.env.RETURN_ORDER ?? "VR-100046";
await run("seed-demo.mjs", ["deliver", RET]);
await run("capture.mjs", ["returns"], { RETURN_ORDER: RET, RETURN_ITEM: process.env.RETURN_ITEM ?? "Harbor 39" });
await run("seed-demo.mjs", ["approve-return"]);
await run("capture.mjs", ["burst"]);
await run("capture.mjs", ["burst2"], { SHIP_ORDER: order });
await run("capture.mjs", ["refund"], { REFUND_ORDER: RET, REFUND_AMOUNT: process.env.REFUND_AMOUNT ?? "890.00" });
console.log("ALL DONE");
