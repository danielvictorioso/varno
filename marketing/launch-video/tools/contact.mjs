// contact.mjs <fmt> <video.mp4> [outPrefix]  - one frame from the middle of every scene, tiled with ffmpeg.
// Writes review/contact-<fmt>.png (all scenes) and review/tmp/part-<fmt>-N.png (6 larger frames each) for close inspection.
import { spawnSync } from "node:child_process";
import { readFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [fmt, video] = process.argv.slice(2);
const tl = JSON.parse(readFileSync(path.join(root, `tools/timeline-${fmt}.json`), "utf8"));
const P = fmt === "9x16";
mkdirSync(path.join(root, "review/tmp"), { recursive: true });
const frames = tl.scenes.map((s) => Math.round((s.t0 + s.d / 2) * 30));
const sel = (list) => list.map((n) => `eq(n\\,${n})`).join("+");
const tile = (list, w, cols, rows, out) => spawnSync("ffmpeg", ["-v", "error", "-y", "-i", path.join(root, video), "-vf", `select='${sel(list)}',scale=${w}:-2,tile=${cols}x${rows}:padding=8:color=0x101010`, "-frames:v", "1", out], { stdio: "inherit" });
const cols = P ? 4 : 4, rows = Math.ceil(frames.length / cols);
tile(frames, P ? 360 : 640, cols, rows, path.join(root, `review/contact-${fmt}.png`));
for (let i = 0; i < frames.length; i += 6) {
  const part = frames.slice(i, i + 6);
  tile(part, P ? 480 : 960, P ? 3 : 2, P ? 2 : 3, path.join(root, `review/tmp/part-${fmt}-${i / 6}.png`));
}
console.log("frames", frames.join(","));
