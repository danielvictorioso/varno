// Generates index.html and compositions/sNN.html from the locked shot list. Run: node tools/build-scenes.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
mkdirSync(path.join(root, "compositions"), { recursive: true });

// id, start, duration (seconds), caption, clip, transition-in, extra seconds kept under the next scene's transition
const S = [
  ["s01", 0, 4, "Flat photos hide the watch.", "b01", "cut", 0, 0.5],
  ["s02", 4, 5, "See the exact watch you are buying.", "b02", "cut", 0, 0.2],
  ["s03", 9, 4, "Watches from $420", "b03", "cut", 0.4, 0.2],
  ["s04", 13, 9, "Finish, dial, strap. Live in 3D.", "b04", "shared", 0, 0.2],
  ["s05", 22, 7, "Turn it. Light it.", "b05", "cut", 0, 0.2],
  ["s06", 29, 5, "Same view on your phone", "b06", "cut", 0, 0.2],
  ["s07", 34, 8, "Free shipping over $250", "b07", "cut", 0.4, 0.2],
  ["s08", 42, 8, "Stock held for 15 minutes", "b08", "drawer", 0, 0.2],
  ["s09", 50, 4, "Test card, no real charge", "b09", "cut", 0, 0.2],
  ["s10", 54, 4, "Order confirmed", "b10", "cut", 0, 0.2],
  ["s11", 58, 5, "Track every order", "b11", "cut", 0, 0.2],
  ["s12", 63, 5, "Run the store from one dashboard", "b12", "cut", 0.4, 0.2],
];

const FONT = `@font-face{font-family:'Archivo';src:url('assets/fonts/archivo.woff2') format('woff2');font-weight:100 900;font-style:normal;}`;
const BASE_CSS = `
#root{position:absolute;inset:0;background:#1A1F27;font-family:'Archivo',sans-serif;overflow:hidden}
#wrap{position:absolute;inset:0}
.frame{position:absolute;top:36px;height:880px;border-radius:14px;overflow:hidden;background:#F2F3F1;box-shadow:0 24px 60px rgba(0,0,0,.45)}
.frame video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.cap{position:absolute;left:96px;right:96px;top:949px;height:72px;display:flex;align-items:center;justify-content:center;color:#F2F3F1;font-size:60px;line-height:72px;font-weight:600;letter-spacing:-0.012em;white-space:nowrap}
.track{position:absolute;top:928px;height:4px;background:rgba(242,243,241,.14);border-radius:2px;overflow:hidden}
.track i{position:absolute;inset:0;background:#E4571E;transform-origin:0 50%;transform:scaleX(0)}
`;

function scene([id, , dur, caption, clip, trans, extra, capIn]) {
  const mobile = id === "s06";
  const frame = mobile ? "left:757px;width:406px;border-radius:34px" : "left:178px;width:1564px";
  const track = mobile ? "left:757px;width:406px" : "left:178px;width:1564px";
  const enter =
    trans === "shared" ? `tl.fromTo("#wrap",{opacity:0,scale:1.045,transformOrigin:"50% 45%"},{opacity:1,scale:1,duration:0.3,ease:"power2.out"},0);`
    : trans === "drawer" ? `tl.fromTo("#wrap",{xPercent:100},{xPercent:0,duration:0.38,ease:"power3.out"},0);`
    : "";
  return `<template>
  <style>
${FONT}
${BASE_CSS}
  </style>
  <div id="root" data-composition-id="${id}" data-width="1920" data-height="1080">
    <div id="wrap">
      <div class="frame" style="${frame}">
        <video id="${id}-v" class="clip" data-start="0" data-duration="${dur}" src="assets/captures/${clip}.mp4" muted playsinline></video>
      </div>
      <div class="track" style="${track}"><i id="${id}-bar"></i></div>
      <div id="${id}-cap" class="cap">${caption}</div>
    </div>
  </div>
  <script>
    const tl = gsap.timeline({ paused: true });
    ${enter}
    tl.fromTo("#${id}-cap",{opacity:0,y:24},{opacity:1,y:0,duration:0.18,ease:"power3.out"},${capIn});
    ${extra ? `tl.to("#${id}-cap",{opacity:0,duration:0.15,ease:"power1.in"},${dur - 0.05});
    tl.to("#${id}-bar",{opacity:0,duration:0.15},${dur - 0.05});` : ""}
    tl.fromTo("#${id}-bar",{scaleX:0},{scaleX:1,duration:${dur - 0.1},ease:"none"},0.05);
    window.__timelines["${id}"] = tl;
  </script>
</template>
`;
}

for (const sc of S) writeFileSync(path.join(root, "compositions", sc[0] + ".html"), scene(sc));

writeFileSync(path.join(root, "compositions", "s13.html"), `<template>
  <style>
${FONT}
#root{position:absolute;inset:0;background:#1A1F27;font-family:'Archivo',sans-serif;overflow:hidden;color:#F2F3F1}
#wrap{position:absolute;inset:0}
#s13-mark{position:absolute;left:0;right:0;top:230px;text-align:center;font-size:56px;font-weight:700;letter-spacing:-0.02em;color:#F2F3F1}
#s13-head{position:absolute;left:160px;right:160px;top:330px;text-align:center;font-size:128px;line-height:1.04;font-weight:600;letter-spacing:-0.03em}
#s13-btn{position:absolute;left:760px;top:710px;width:400px;height:104px;border-radius:8px;background:#F2F3F1;color:#151B26;display:flex;align-items:center;justify-content:center;font-size:44px;font-weight:600;overflow:hidden}
#s13-tick{position:absolute;left:0;bottom:0;height:5px;width:100%;background:#E4571E;transform-origin:0 50%;transform:scaleX(0)}
#s13-note{position:absolute;left:0;right:0;top:912px;text-align:center;font-size:36px;font-weight:400;color:rgba(242,243,241,.72)}
  </style>
  <div id="root" data-composition-id="s13" data-width="1920" data-height="1080">
    <div id="wrap">
      <div id="s13-mark">Varno</div>
      <h1 id="s13-head">See the exact watch you are buying.</h1>
      <div id="s13-btn">Shop watches<i id="s13-tick"></i></div>
      <p id="s13-note">Sample store. Models are procedural stand-ins.</p>
    </div>
  </div>
  <script>
    const tl = gsap.timeline({ paused: true });
    tl.fromTo("#wrap",{opacity:0},{opacity:1,duration:0.4,ease:"power2.out"},0);
    tl.fromTo("#s13-head",{opacity:0,y:24},{opacity:1,y:0,duration:0.18,ease:"power3.out"},0.5);
    tl.fromTo("#s13-btn",{opacity:0,y:24},{opacity:1,y:0,duration:0.18,ease:"power3.out"},1.0);
    tl.fromTo("#s13-tick",{scaleX:0},{scaleX:1,duration:1.6,ease:"power2.inOut"},1.4);
    tl.fromTo("#s13-note",{opacity:0},{opacity:1,duration:0.3,ease:"power2.out"},1.8);
    window.__timelines["s13"] = tl;
  </script>
</template>
`);

const hosts = S.map(([id, start, dur, , , , extra], i) => `      <div id="${id}" data-composition-id="${id}" data-composition-src="compositions/${id}.html" data-start="${start}" data-duration="${+(dur + extra).toFixed(2)}" data-track-index="${i % 2}" data-track-kind="graphics" data-width="1920" data-height="1080" style="z-index:${i + 1}"></div>`);
hosts.push(`      <div id="s13" data-composition-id="s13" data-composition-src="compositions/s13.html" data-start="68" data-duration="4" data-track-index="1" data-track-kind="graphics" data-width="1920" data-height="1080" style="z-index:13"></div>`);

writeFileSync(path.join(root, "index.html"), `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1920, height=1080" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      :root { --ink: #151B26; --ground: #F2F3F1; --stage: #1A1F27; --signal: #E4571E; }
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: 1920px; height: 1080px; overflow: hidden; background: var(--stage); }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="72" data-width="1920" data-height="1080">
${hosts.join("\n")}
    </div>
    <script>
      window.__timelines = window.__timelines || {};
      const tl = gsap.timeline({ paused: true });
      window.__timelines["main"] = tl;
      tl.seek(0);
    </script>
  </body>
</html>
`);
console.log("scenes written");
