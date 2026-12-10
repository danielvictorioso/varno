// peek.mjs <frameDir|clip.mp4> <out.png> <frame...>  - contact strip (3 per row, 640 wide) of chosen frames, for eyeballing captures
import { spawnSync } from "node:child_process";
const [src, out, ...frames] = process.argv.slice(2);
const isVideo = /\.mp4$/.test(src);
const inputs = [], fc = [];
frames.forEach((f, i) => {
  if (isVideo) inputs.push("-i", src);
  else inputs.push("-i", `${src}/${String(f).padStart(5, "0")}.jpg`);
  fc.push(`[${i}:v]${isVideo ? `select=eq(n\\,${f}),` : ""}scale=640:360:force_original_aspect_ratio=decrease,pad=640:360:(ow-iw)/2:(oh-ih)/2:color=0x808080[v${i}]`);
});
const layout = frames.map((_, i) => `${(i % 3) * 640}_${Math.floor(i / 3) * 360}`).join("|");
const graph = `${fc.join(";")};${frames.map((_, i) => `[v${i}]`).join("")}xstack=inputs=${frames.length}:layout=${layout}`;
const r = spawnSync("ffmpeg", ["-v", "error", "-y", ...inputs, "-filter_complex", graph, "-frames:v", "1", out], { stdio: "inherit" });
process.exit(r.status ?? 1);
