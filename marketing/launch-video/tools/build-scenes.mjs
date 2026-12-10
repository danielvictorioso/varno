// Generates the HyperFrames project for the v1.1 film from the locked shot list in SCRIPT.md.
//   node tools/build-scenes.mjs 16x9   -> index.html + compositions/sNN.html (1920x1080)
//   node tools/build-scenes.mjs 9x16   -> portrait/index.html + portrait/compositions/sNN.html (1080x1920, 45 s cut)
// Also writes captions.srt (16x9 timings) and tools/timeline-<fmt>.json (scene starts, voice starts) for tools/mix.mjs.
import { mkdirSync, writeFileSync, readFileSync, existsSync, cpSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FMT = process.argv[2] ?? "16x9";
const P = FMT === "9x16";
const W = P ? 1080 : 1920, H = P ? 1920 : 1080;
const OUTDIR = P ? path.join(root, "portrait") : root;
mkdirSync(path.join(OUTDIR, "compositions"), { recursive: true });
const timing = JSON.parse(readFileSync(path.join(root, "tools/voice-timing.json"), "utf8"));
const f2 = (n) => +n.toFixed(3);
const STAGGER = 4 / 30;

// ---------- voice lines and caption phrases (voice text verbatim, cut on phrase boundaries) ----------
const VO = {
  "01": ["You can't turn a photo over in your hand."],
  "02": ["So we built a watch store where you can."],
  "03": ["Every finish,", "every dial,", "every strap renders live,", "exactly as it ships."],
  "04": ["Collections tell you why a piece exists,"],
  "05": ["compare puts three side by side,"],
  "06": ["and the strap guide only shows\nwhat fits your lugs."],
  "07": ["Save it, add it, pay.", "Your address is already there."],
  "08": ["Then follow it,", "checkpoint by checkpoint,", "with an email at every step."],
  "09": ["Returns take three steps,", "not a support ticket."],
  "10": ["Your account keeps addresses,", "preferences and security in one place."],
  "11": ["Behind the counter,", "staff see the whole store at a glance,"],
  "12": ["upload images,", "curate collections and ship,"],
  "13": ["while every refund and change", "lands in an audit log."],
  "14": ["Varno.", "Turn it, then buy it."],
};
// boundaries between phrases, snapped to the nearest detected pause (else proportional to characters)
function phrases(vo) {
  const lines = VO[vo], tm = timing[vo];
  const chars = lines.map((l) => l.replace(/\s/g, "").length), total = chars.reduce((a, b) => a + b, 0);
  const cuts = [0];
  let acc = 0;
  for (let i = 0; i < lines.length - 1; i++) {
    acc += chars[i];
    const guess = (acc / total) * tm.speechEnd;
    const near = tm.pauses.map(([a, b]) => ({ m: (a + b) / 2, a, b })).sort((x, y) => Math.abs(x.m - guess) - Math.abs(y.m - guess))[0];
    cuts.push(near && Math.abs(near.m - guess) < 0.45 ? near.b - 0.03 : guess);
  }
  cuts.push(tm.speechEnd + 0.55);
  return lines.map((text, i) => ({ text, a: cuts[i], b: i === lines.length - 1 ? cuts[i + 1] : cuts[i + 1] - 0.02 }));
}

// ---------- scenes ----------
// title: [text, "l"|"b"] words; clips: shots of capture clips (at = local start, dur, from = seconds into the capture)
// 16:9 geometry: panel is the screen window; crop picks a css region of the capture; sz = capture css size.
const S = [
  { id: "s01", n: 1, d: 3, vo: "01", title: [["You can't turn a", "l"], ["photo.", "b"]], macro: { x: 740, y: 200, w: 400, h: 355 }, glow: true, clips: [{ src: "c01", at: 0, dur: 3, from: 0 }], sz: [1280, 720], tilt: [-12, 5] },
  { id: "s02", n: 2, d: 5, vo: "02", title: [["Turn it. Light it.", "l"], ["Know it.", "b"]], clips: [{ src: "c02", at: 0, dur: 5, from: 0 }], sz: [1280, 720], oy: -20, tilt: [10, 5], push: [1, 1.06, 40, 50], ghost: "c01" },
  { id: "s03", n: 3, d: 7, vo: "03", title: [["Every variant, live in", "l"], ["3D", "b"]], clips: [{ src: "c03", at: 0, dur: 7, from: 0 }], sz: [1280, 720], oy: -20, tilt: [-10, 5], zooms: [[0.5, 1.4, 1.3, 58, 52], [6.4, 7, 1, 58, 52]], ghost: "c02", pc: { x: 320, w: 640, o: 0 } },
  { id: "s04", n: 4, d: 7, vo: "04", title: [["Collections with a", "l"], ["story", "b"]], clips: [{ src: "c04", at: 0, dur: 7, from: 0 }], sz: [1280, 720], oy: -20, tilt: [10, 5], push: [1, 1.05, 50, 40], ghost: "c03" },
  { id: "s05", n: 5, d: 6, vo: "05", title: [["Compare up to", "l"], ["three", "b"]], clips: [{ src: "c05", at: 0, dur: 6, from: 0 }], sz: [1280, 720], oy: -20, tilt: [-10, 5], zooms: [[3.3, 4.1, 1.22, 50, 38]], ghost: "c04" },
  { id: "s06", n: 6, d: 5, vo: "06", title: [["Straps that actually", "l"], ["fit", "b"]], clips: [{ src: "c06", at: 0, dur: 5, from: 0 }], sz: [1280, 720], oy: -20, tilt: [10, 5], push: [1, 1.05, 50, 50], ghost: "c05" },
  { id: "s07", n: 7, d: 8, vo: "07", title: [["Saved, added,", "l"], ["paid", "b"]], phone: true, clips: [{ src: "c07", at: 0, dur: 8, from: 0 }], sz: [390, 844], tilt: [-12, 4], ghost: "c06" },
  { id: "s08", n: 8, d: 8, vo: "08", title: [["Track every", "l"], ["step", "b"]], clips: [{ src: "c08a", at: 0, dur: 4, from: 0 }, { src: "c08b", at: 4, dur: 4, from: 0 }], sz: [1280, 800], tilt: [10, 5], zooms: [[0.6, 1.8, 1.12, 40, 60], [5.2, 6.2, 1.15, 50, 40]], ghost: "c07", pc: { x: 256, w: 768, o: 0 } },
  { id: "s09", n: 9, d: 6, vo: "09", title: [["Returns in three", "l"], ["steps", "b"]], clips: [{ src: "c09", at: 0, dur: 6, from: 0 }], sz: [1280, 800], tilt: [-10, 5], push: [1, 1.05, 50, 30], ghost: "c08a" },
  { id: "s10", n: 10, d: 6, vo: "10", title: [["Your account, your", "l"], ["controls", "b"]], clips: [{ src: "c10", at: 0, dur: 6, from: 0 }], sz: [1280, 800], tilt: [10, 5], push: [1, 1.05, 50, 40], ghost: "c09" },
  { id: "s11", n: 11, d: 9, vo: "11", title: [["The store, at a", "l"], ["glance", "b"]], clips: [{ src: "c11", at: 0, dur: 9, from: 0.3 }], sz: [1280, 800], tilt: [-10, 5], push: [1, 1.07, 50, 35], ghost: "c10", pc: { x: 256, w: 768, o: 0 } },
  { id: "s12", n: 12, d: 6, vo: "12", title: [["Upload,", "l"], ["curate,", "l"], ["ship", "b"]], burst: true, clips: [{ src: "c12a", at: 0, dur: 1.3, from: 0 }, { src: "c12b", at: 1.3, dur: 1.2, from: 0.2 }, { src: "c12c", at: 2.5, dur: 1.2, from: 0.6 }, { src: "c12d", at: 3.7, dur: 1.15, from: 0.1 }, { src: "c12e", at: 4.85, dur: 1.15, from: 0.1 }], sz: [1280, 800], tilt: [0, 0], ghost: "c11" },
  { id: "s13", n: 13, d: 4, vo: "13", title: [["Every change on", "l"], ["record", "b"]], clips: [{ src: "c13", at: 0, dur: 4, from: 0 }], sz: [1280, 800], tilt: [10, 5], push: [1, 1.04, 50, 40], ghost: "c12c" },
  { id: "s14", n: 14, d: 4, vo: "14", end: true },
  { id: "s15", n: 15, d: 4, card: true },
];
// 9:16 cut: scene order, durations (45 s)
const CUT = { s01: 3, s02: 4, s03: 5.6, s07: 8, s08: 7, s11: 7, s14: 5.4, s15: 5 };
const scenes = (P ? S.filter((s) => CUT[s.id]) : S).map((s) => ({ ...s, d: P ? CUT[s.id] : s.d }));
let t = 0;
for (const s of scenes) { s.t0 = f2(t); t += s.d; }
const TOTAL = f2(t);
if (P) { // retime multi-shot scenes for the cut
  const byId = Object.fromEntries(scenes.map((s) => [s.id, s]));
  byId.s02.clips = [{ src: "c02", at: 0, dur: 4, from: 0 }];
  byId.s03.clips = [{ src: "c03", at: 0, dur: 5.6, from: 0.4 }];
  byId.s03.zooms = []; byId.s03.push = null; byId.s02.push = null;
  // Crops end on clean edges: below the store nav, past the admin sidebar, between rows. Never through a word.
  byId.s02.pc = { x: 260, w: 1000, y: 108, h: 562 }; byId.s03.pc = { x: 260, w: 1000, y: 108, h: 562 };
  byId.s11.pc = { x: 241, w: 1039, y: 0, h: 765 }; byId.s08.pc = { x: 280, w: 1000, y: 66, h: 584 };
  byId.s07.clips = [{ src: "c07", at: 0, dur: 8, from: 0 }];
  byId.s08.clips = [{ src: "c08a", at: 0, dur: 3.5, from: 0.2 }, { src: "c08b", at: 3.5, dur: 3.5, from: 0, pc: { x: 220, w: 1060, y: 54, h: 619 } }];
  byId.s08.zooms = [];
  byId.s11.clips = [{ src: "c11", at: 0, dur: 7, from: 0.3 }];
}

// ---------- shared css / helpers ----------
const FONT = `@font-face{font-family:'Archivo';src:url('assets/fonts/archivo.woff2') format('woff2');font-weight:100 900;font-style:normal;}`;
const CAP_BOTTOM = P ? 250 : 108;
const TITLE_SIZE = P ? 104 : 72;
const CSS = `
${FONT}
#root{position:absolute;inset:0;background:#1A1F27;font-family:'Archivo',sans-serif;overflow:hidden;color:#F2F3F1}
.persp{position:absolute;inset:0;perspective:1800px}
.glow{position:absolute;border-radius:50%;background:radial-gradient(closest-side,rgba(228,87,30,.20),rgba(228,87,30,0))}
.ghost{position:absolute;opacity:.42;border-radius:8px;overflow:hidden}
.ghost img{display:block;width:100%;height:100%;object-fit:cover}
.panel{position:absolute;border-radius:8px;box-shadow:0 40px 90px rgba(0,0,0,.55),0 12px 28px rgba(0,0,0,.4);background:#F2F3F1;transform-origin:50% 50%}
.crop{position:absolute;inset:0;overflow:hidden;border-radius:8px}
.zoom{position:absolute;left:0;top:0}
.zoom video,.zoom img{position:absolute;display:block}
.phone{border-radius:46px;background:#10141A;border:7px solid #3A4352;box-shadow:0 40px 90px rgba(0,0,0,.55)}
.phone .crop{border-radius:38px}
.title{position:absolute;font-weight:300;line-height:1.06;letter-spacing:-0.015em;color:#F2F3F1}
.title .w{display:inline-block;white-space:pre}
.title .b{font-weight:600}
.cap{position:absolute;left:0;right:0;bottom:${CAP_BOTTOM}px;display:flex;justify-content:center;pointer-events:none}
.cap span{display:block;font-size:${P ? 40 : 32}px;line-height:1.28;font-weight:600;text-align:center;white-space:pre;color:#F2F3F1;background:rgba(26,31,39,.6);padding:10px 24px;border-radius:6px}
`;
const attr = (o) => Object.entries(o).map(([k, v]) => `${k}="${v}"`).join(" ");

function titleHtml(s, pos) {
  const words = [];
  for (const [text, w] of s.title) for (const word of text.split(" ")) words.push([word, w]);
  const html = words.map(([w, wt], i) => `<span class="w ${wt === "b" ? "b" : ""}" id="${s.id}-w${i}">${w}${i < words.length - 1 ? " " : ""}</span>`).join("");
  return { words, html: `<div class="title" id="${s.id}-title" style="${pos};font-size:${TITLE_SIZE}px">${html}</div>` };
}
function titleTween(s, words, t0, t1, cuts) {
  let js = "";
  words.forEach((_, i) => {
    const at = cuts ? cuts[Math.min(i, cuts.length - 1)] : t0 + i * STAGGER;
    js += `tl.fromTo("#${s.id}-w${i}",{opacity:0,y:12},{opacity:1,y:0,duration:0.3,ease:"power3.out"},${f2(at)});\n`;
  });
  js += `tl.to("#${s.id}-title",{opacity:0,duration:${f2(8 / 30)},ease:"power2.in"},${f2(t1 - 8 / 30)});\n`;
  return js;
}

const capRows = []; // global caption timings for the SRT / the check
function captionsHtml(s) {
  if (!s.vo) return { html: "", js: "" };
  const base = 0.3;
  let html = "", js = "";
  phrases(s.vo).forEach((p, i) => {
    const a = f2(base + p.a), b = f2(Math.min(s.d - 0.02, base + p.b)), id = `${s.id}-c${i}`;
    html += `<div class="cap clip" id="${id}" data-start="${a}" data-duration="${f2(b - a)}"><span id="${id}t">${p.text}</span></div>\n`;
    js += `tl.fromTo("#${id}t",{opacity:0},{opacity:1,duration:0.13,ease:"power1.out"},${a});\n`;
    capRows.push({ a: f2(s.t0 + a), b: f2(s.t0 + b), text: p.text.replace("\n", " ") });
  });
  return { html, js };
}

// ---------- one scene ----------
function sceneHtml(s, idx) {
  const cap = captionsHtml(s);
  let body = "", js = "";
  const tiltSign = idx % 2 ? 1 : -1;
  const [ry0, rx0] = s.tilt ?? [10, 5];

  if (s.end) return endCard(s, cap);
  if (s.card) return buildCard(s);

  // geometry
  let panel, titlePos, vid;
  const [cw, ch] = s.sz;
  if (!P) {
    if (s.phone) {
      const h = 706, w = Math.round(h * 390 / 844) + 14;
      panel = { x: 1240, y: 130, w, h: h + 14 };
      titlePos = "left:192px;top:380px;width:760px";
      vid = { sc: h / 844, vx: 0, vy: 0 };
    } else if (s.macro) {
      const m = s.macro;
      panel = { x: 900, y: 200, w: 720, h: 640 };
      titlePos = "left:192px;top:330px;width:640px;font-size:92px";
      const sc = panel.w / m.w;
      vid = { sc, vx: -m.x * sc, vy: -m.y * sc };
    } else {
      const sc = Math.min(1240 / cw, 645 / ch); // the whole capture fits the panel, nothing is cropped
      const pw = Math.round(cw * sc), ph = Math.round(ch * sc);
      panel = { x: Math.round((1920 - pw) / 2), y: 205 + Math.round((645 - ph) / 2), w: pw, h: ph };
      titlePos = "left:192px;top:104px;width:1536px";
      vid = { sc: pw / cw, vx: 0, vy: 0 };
    }
  } else {
    if (s.phone) {
      const h = 1230, w = Math.round(h * 390 / 844) + 14;
      panel = { x: Math.round((W - w) / 2), y: 380, w, h: h + 14 };
      titlePos = "left:90px;top:130px;width:900px";
      vid = { sc: h / 844, vx: 0, vy: 0 };
    } else if (s.macro) {
      const m = s.macro;
      panel = { x: 60, y: 440, w: 960, h: 850 };
      titlePos = "left:90px;top:170px;width:900px";
      const sc = panel.w / m.w;
      vid = { sc, vx: -m.x * sc, vy: -m.y * sc };
    } else {
      const pc = s.pc ?? { x: 256, w: 768 };
      const sc = 960 / pc.w;
      const ph = Math.min(1060, Math.round((pc.h ?? ch) * sc));
      // centred between the two-line title (ends near y 400) and the caption (starts near y 1570)
      panel = { x: 60, y: Math.round(985 - ph / 2), w: 960, h: ph };
      titlePos = "left:90px;top:150px;width:900px";
      vid = { sc, vx: -pc.x * sc, vy: -(pc.y ?? 0) * sc };
    }
  }
  const vidBase = vid;
  const pad = s.phone ? 7 : 0; // phone border
  const inner = { w: panel.w - 2 * pad, h: panel.h - 2 * pad };

  // ghost panel (blurred neighbour)
  const gw = P ? 700 : 760, gh = P ? 600 : 430;
  const ghostPos = P ? { x: -250 + (idx % 2) * 570, y: 1380 } : { x: idx % 2 ? 1330 : -230, y: idx % 2 ? 610 : 180 };
  const hasGhost = s.ghost && !P && !s.phone; // 9:16: no ghost panels, they sat behind the captions
  const ghost = hasGhost ? `<div class="ghost" id="${s.id}-ghost" style="left:${ghostPos.x}px;top:${ghostPos.y}px;width:${gw}px;height:${gh}px"><img src="assets/captures/${s.ghost}-ghost.jpg"></div>` : "";

  const t = titleHtml(s, titlePos);
  const vids = s.clips.map((c, i) => {
    const vid = c.pc && P ? { sc: panel.w / c.pc.w, vx: -c.pc.x * panel.w / c.pc.w, vy: -(c.pc.y ?? 0) * panel.w / c.pc.w } : vidBase;
    const vw = Math.round(cw * vid.sc * 1000) / 1000, vh = Math.round(ch * vid.sc * 1000) / 1000;
    return `<video id="${s.id}-v${i}" class="clip" data-start="${c.at}" data-duration="${c.dur}" data-media-start="${c.from}" src="assets/captures/${c.src}.mp4" muted playsinline style="left:${f2(vid.vx)}px;top:${f2(vid.vy)}px;width:${vw}px;height:${vh}px"></video>`;
  }).join("\n        ");

  body = `
    <div class="persp">
      ${s.glow ? `<div class="glow" style="left:760px;top:60px;width:1100px;height:1000px"></div>` : ""}
      ${ghost}
      <div class="panel ${s.phone ? "phone" : ""}" id="${s.id}-panel" style="left:${panel.x}px;top:${panel.y}px;width:${panel.w}px;height:${panel.h}px">
        <div class="crop" style="inset:${pad}px"><div class="zoom" id="${s.id}-zoom" style="width:${inner.w}px;height:${inner.h}px">
        ${vids}
        </div></div>
      </div>
    </div>
    ${t.html}
    ${cap.html}`;

  // motion
  const ry = ry0 * tiltSign, rot = P ? 0 : 0;
  js += s.burst
    ? `tl.fromTo("#${s.id}-panel",{opacity:0,scale:0.97},{opacity:1,scale:1,duration:0.2,ease:"power3.out"},0);\n`
    : `tl.fromTo("#${s.id}-panel",{opacity:${s.macro ? 1 : 0},rotationY:${ry},rotationX:${rx0},y:36,scale:0.96},{opacity:1,rotationY:0,rotationX:0,y:0,scale:1,duration:0.75,ease:"expo.out"},0);\n`;
  if (hasGhost) js += `tl.fromTo("#${s.id}-ghost",{opacity:0},{opacity:0.42,duration:0.6,ease:"power1.out"},0.1);\n`;
  const origin = (x, y) => `${x}% ${y}%`;
  if (s.push) js += `tl.fromTo("#${s.id}-zoom",{scale:${s.push[0]},transformOrigin:"${origin(s.push[2], s.push[3])}"},{scale:${s.push[1]},duration:${s.d},ease:"none"},0);\n`;
  if (s.macro) js += `tl.fromTo("#${s.id}-zoom",{scale:1,transformOrigin:"50% 50%"},{scale:1.06,duration:${s.d},ease:"none"},0);\n`;
  if (s.zooms) s.zooms.forEach(([a, b, sc, ox, oy], i) => { js += `tl.to("#${s.id}-zoom",{scale:${sc},transformOrigin:"${origin(ox, oy)}",duration:${f2(b - a)},ease:"power2.inOut"},${a});\n`; });
  if (s.burst) {
    const cuts = s.clips.map((c) => c.at).slice(0, 3);
    js += titleTween(s, t.words, 0, s.d, [0.15, 1.5, 3.0]);
  } else js += titleTween(s, t.words, 0.25, s.d - 0.05);
  js += cap.js;

  return wrap(s, body, js);
}

function wrap(s, body, js) {
  return `<template>
  <style>${CSS}</style>
  <div id="root" data-composition-id="${s.id}" data-width="${W}" data-height="${H}">${body}
  </div>
  <script>
    const tl = gsap.timeline({ paused: true });
${js}    window.__timelines["${s.id}"] = tl;
  </script>
</template>
`;
}

function endCard(s, cap) {
  const wm = P ? 220 : 140; // wordmark 13% of frame height (16:9)
  const sub = P ? 84 : 64;
  const cx = P ? "left:0;right:0;text-align:center" : "left:0;right:0;text-align:center";
  const body = `
    <div class="glow" style="left:${P ? -100 : 360}px;top:${P ? 300 : -120}px;width:${P ? 1280 : 1200}px;height:${P ? 1280 : 1200}px"></div>
    <div class="ghost" style="left:0;top:0;width:${W}px;height:${H}px;opacity:.07;border-radius:0"><img src="assets/captures/c13-ghost.jpg"></div>
    <img id="s14-watch" src="assets/captures/watch-end.jpg" style="position:absolute;left:${P ? 90 : 700}px;top:${P ? 260 : 70}px;width:${P ? 900 : 520}px;opacity:0;-webkit-mask-image:radial-gradient(closest-side,#000 35%,transparent 100%);mask-image:radial-gradient(closest-side,#000 35%,transparent 100%)">
    <div class="title" id="s14-wm" style="${cx};top:${P ? 1060 : 560}px;font-size:${wm}px;font-weight:600;letter-spacing:-0.03em"><span class="w" id="s14-a0">Varno</span></div>
    <div class="title" id="s14-title" style="${cx};top:${P ? 1330 : 740}px;font-size:${sub}px"><span class="w" id="s14-w0">Turn</span> <span class="w" id="s14-w1">it.</span> <span class="w" id="s14-w2">Then</span> <span class="w b" id="s14-w3">buy</span> <span class="w b" id="s14-w4">it.</span></div>
    ${cap.html}`;
  let js = `tl.fromTo("#s14-watch",{opacity:0,scale:0.94},{opacity:1,scale:1,duration:1.2,ease:"power2.out"},0);\n`;
  js += `tl.fromTo("#s14-a0",{opacity:0,y:12},{opacity:1,y:0,duration:0.35,ease:"power3.out"},0.2);\n`;
  for (let i = 0; i < 5; i++) js += `tl.fromTo("#s14-w${i}",{opacity:0,y:12},{opacity:1,y:0,duration:0.3,ease:"power3.out"},${f2(0.9 + i * STAGGER)});\n`;
  js += cap.js;
  return wrap(s, body, js);
}

function buildCard(s) {
  const l1 = "Full-stack build: ASP.NET Core 10, React 19, Three.js, PostgreSQL 17, Docker";
  const l2 = "Sample store. Procedural models. Test-mode payments. Voice: ElevenLabs.";
  const tsz = P ? 104 : 72;
  const body = `
    <div class="title" id="s15-title" style="left:${P ? 90 : 192}px;top:${P ? 640 : 380}px;width:${P ? 900 : 1500}px;font-size:${tsz}px"><span class="w" id="s15-w0">Built</span> <span class="w b" id="s15-w1">end</span> <span class="w b" id="s15-w2">to</span> <span class="w b" id="s15-w3">end</span></div>
    <div class="title" id="s15-l1" style="left:${P ? 90 : 192}px;top:${P ? 900 : 560}px;width:${P ? 900 : 1500}px;font-size:${P ? 46 : 36}px;font-weight:400;line-height:1.35">${l1}</div>
    <div class="title" id="s15-l2" style="left:${P ? 90 : 192}px;top:${P ? 1120 : 660}px;width:${P ? 900 : 1500}px;font-size:${P ? 34 : 28}px;font-weight:300;line-height:1.4;color:rgba(242,243,241,.72)">${l2}</div>
    <div id="s15-rule" style="position:absolute;left:${P ? 90 : 192}px;top:${P ? 860 : 530}px;width:${P ? 300 : 220}px;height:4px;background:#E4571E;transform-origin:0 50%"></div>`;
  let js = `tl.fromTo("#s15-rule",{scaleX:0},{scaleX:1,duration:0.7,ease:"expo.out"},0.1);\n`;
  for (let i = 0; i < 4; i++) js += `tl.fromTo("#s15-w${i}",{opacity:0,y:12},{opacity:1,y:0,duration:0.3,ease:"power3.out"},${f2(0.2 + i * STAGGER)});\n`;
  js += `tl.fromTo("#s15-l1",{opacity:0,y:12},{opacity:1,y:0,duration:0.4,ease:"power3.out"},0.4);\n`;
  js += `tl.fromTo("#s15-l2",{opacity:0,y:12},{opacity:1,y:0,duration:0.4,ease:"power3.out"},0.8);\n`;
  return wrap(s, body, js);
}

// ---------- write ----------
scenes.forEach((s, i) => writeFileSync(path.join(OUTDIR, "compositions", `${s.id}.html`), sceneHtml(s, i)));
const hosts = scenes.map((s, i) => `      <div id="${s.id}" data-composition-id="${s.id}" data-composition-src="compositions/${s.id}.html" data-start="${s.t0}" data-duration="${s.d}" data-track-index="${i % 2}" data-track-kind="graphics" data-width="${W}" data-height="${H}" style="z-index:${i + 1}"></div>`).join("\n");
const audioFile = `assets/audio/mix-${FMT}.wav`;
const index = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${W}, height=${H}" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      :root { --ink: #151B26; --ground: #F2F3F1; --stage: #1A1F27; --signal: #E4571E; }
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: ${W}px; height: ${H}px; overflow: hidden; background: var(--stage); }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="${TOTAL}" data-width="${W}" data-height="${H}">
${hosts}
      <audio id="mix" src="${audioFile}" data-start="0" data-duration="${TOTAL}" data-track-index="3" data-volume="1"></audio>
    </div>
    <script>
      window.__timelines = window.__timelines || {};
      const tl = gsap.timeline({ paused: true });
      window.__timelines["main"] = tl;
      tl.seek(0);
    </script>
  </body>
</html>
`;
writeFileSync(path.join(OUTDIR, "index.html"), index);
if (P) for (const f of ["hyperframes.json", "meta.json", "package.json"]) cpSync(path.join(root, f), path.join(OUTDIR, f));

// timeline for the mixer: voice line starts (scene start + 0.3 s) and the music cues
const voices = scenes.filter((s) => s.vo).map((s) => ({ vo: s.vo, at: f2(s.t0 + 0.3), dur: timing[s.vo].dur }));
writeFileSync(path.join(root, `tools/timeline-${FMT}.json`), JSON.stringify({ total: TOTAL, voices, scenes: scenes.map((s) => ({ id: s.id, t0: s.t0, d: s.d })) }, null, 1));

if (!P) { // captions.srt with the real timings
  const ts = (x) => { const ms = Math.round(x * 1000); const p = (n, l = 2) => String(n).padStart(l, "0"); return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`; };
  writeFileSync(path.join(root, "captions.srt"), capRows.map((r, i) => `${i + 1}\n${ts(r.a)} --> ${ts(r.b)}\n${r.text.replace(/ ?\n ?/g, "\n")}\n`).join("\n"));
}
// the assembled watch for the end card: the last hero frame, cropped to the stage
if (!existsSync(path.join(root, "assets/captures/watch-end.jpg")) && existsSync(path.join(root, "captures/c01/00109.jpg"))) {
  spawnSync("ffmpeg", ["-v", "error", "-y", "-i", path.join(root, "captures/c01/00109.jpg"), "-vf", "crop=900:900:1427:292", "-q:v", "3", path.join(root, "assets/captures/watch-end.jpg")]);
}
console.log(`${FMT}: ${scenes.length} scenes, ${TOTAL} s`);
