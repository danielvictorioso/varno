// Mixes voice lines + music bed into assets/audio/mix-<fmt>.wav: voice at scene start + 0.3 s, music ducked 10 dB under the
// voice by a smoothed envelope, then a two-pass loudnorm to -16 LUFS integrated with a -1.5 dBTP ceiling.
// Usage: node tools/mix.mjs 16x9|9x16   (needs tools/timeline-<fmt>.json from build-scenes.mjs)
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FMT = process.argv[2] ?? "16x9";
const tl = JSON.parse(readFileSync(path.join(root, `tools/timeline-${FMT}.json`), "utf8"));
const timing = JSON.parse(readFileSync(path.join(root, "tools/voice-timing.json"), "utf8"));
const bed = FMT === "9x16" ? "assets/music/bed-9x16.wav" : "assets/music/bed.wav";
const SR = 48000, DUCK = Math.pow(10, -10 / 20);
const MUSIC_GAIN = 0.55;
mkdirSync(path.join(root, "assets/audio"), { recursive: true });

// duck envelope: 1 normally, 0.316 while a voice line speaks; 150 ms attack, 500 ms release
const n = Math.ceil((tl.total + 1) * SR);
const target = new Float32Array(n).fill(1);
for (const v of tl.voices) {
  const a = Math.floor((v.at - 0.05) * SR), b = Math.floor((v.at + timing[v.vo].speechEnd + 0.15) * SR);
  for (let i = Math.max(0, a); i < Math.min(n, b); i++) target[i] = DUCK;
}
const env = Buffer.alloc(n * 2);
let g = 1;
const atk = 1 - Math.exp(-1 / (0.15 * SR)), rel = 1 - Math.exp(-1 / (0.5 * SR));
for (let i = 0; i < n; i++) { g += (target[i] - g) * (target[i] < g ? atk : rel); env.writeInt16LE(Math.round(g * 32767), i * 2); }
const hdr = Buffer.alloc(44);
hdr.write("RIFF", 0); hdr.writeUInt32LE(36 + env.length, 4); hdr.write("WAVEfmt ", 8); hdr.writeUInt32LE(16, 16); hdr.writeUInt16LE(1, 20); hdr.writeUInt16LE(1, 22);
hdr.writeUInt32LE(SR, 24); hdr.writeUInt32LE(SR * 2, 28); hdr.writeUInt16LE(2, 32); hdr.writeUInt16LE(16, 34); hdr.write("data", 36); hdr.writeUInt32LE(env.length, 40);
const envPath = path.join(root, `assets/audio/duck-${FMT}.wav`);
writeFileSync(envPath, Buffer.concat([hdr, env]));

const inputs = ["-i", path.join(root, bed), "-i", envPath];
const parts = [`[0:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[m0]`, `[1:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=mono[e0]`, `[m0][e0]amultiply[mduck]`, `[mduck]volume=${MUSIC_GAIN}[music]`];
tl.voices.forEach((v, i) => {
  inputs.push("-i", path.join(root, `assets/voice/vo-${v.vo}.wav`));
  const ms = Math.round(v.at * 1000);
  parts.push(`[${i + 2}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,adelay=${ms}|${ms}[v${i}]`);
});
parts.push(`${tl.voices.map((_, i) => `[v${i}]`).join("")}amix=inputs=${tl.voices.length}:normalize=0:duration=longest[voice]`);
parts.push(`[voice][music]amix=inputs=2:normalize=0:duration=longest,atrim=0:${tl.total},asetpts=N/SR/TB[pre]`);

const run = (extra, out) => spawnSync("ffmpeg", ["-hide_banner", "-y", ...inputs, "-filter_complex", [...parts, `[pre]${extra}[out]`].join(";"), "-map", "[out]", ...out], { encoding: "utf8", maxBuffer: 1 << 26 });
const p1 = run("loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json", ["-f", "null", "-"]);
const js = JSON.parse(/\{[^{}]*"input_i"[^{}]*\}/.exec(p1.stderr)[0]);
console.log("pass 1:", js.input_i, "LUFS,", js.input_tp, "dBTP");
const outPath = path.join(root, `assets/audio/mix-${FMT}.wav`);
const p2 = run(`loudnorm=I=-16:TP=-1.5:LRA=11:measured_I=${js.input_i}:measured_TP=${js.input_tp}:measured_LRA=${js.input_lra}:measured_thresh=${js.input_thresh}:offset=${js.target_offset}:linear=true,aresample=48000`, ["-ar", "48000", "-c:a", "pcm_s16le", outPath]);
if (p2.status !== 0) { console.error(p2.stderr.slice(-1500)); process.exit(1); }
const chk = spawnSync("ffmpeg", ["-hide_banner", "-i", outPath, "-af", "ebur128=peak=true", "-f", "null", "-"], { encoding: "utf8" });
const tail = chk.stderr.slice(chk.stderr.lastIndexOf("Summary"));
console.log(tail.replace(/\n+/g, "\n"));
