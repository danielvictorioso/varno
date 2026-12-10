// Measures each voice line (assets/voice/vo-NN.wav): total length, end of speech and the internal pauses (>= 0.1 s),
// writes tools/voice-timing.json. Caption phrase cuts snap to these pauses.
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = {};
for (let i = 1; i <= 14; i++) {
  const id = String(i).padStart(2, "0");
  const f = path.join(root, `assets/voice/vo-${id}.wav`);
  const r = spawnSync("ffmpeg", ["-hide_banner", "-i", f, "-af", "silencedetect=noise=-36dB:d=0.1", "-f", "null", "-"], { encoding: "utf8" });
  const txt = r.stderr;
  const dur = /Duration: (\d+):(\d+):([\d.]+)/.exec(txt);
  const d = +dur[1] * 3600 + +dur[2] * 60 + +dur[3];
  const starts = [...txt.matchAll(/silence_start: ([\d.]+)/g)].map((m) => +m[1]);
  const ends = [...txt.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
  const pauses = starts.map((s, k) => [s, ends[k] ?? d]);
  const last = pauses.length && pauses[pauses.length - 1][1] >= d - 0.02 ? pauses.pop() : null;
  out[id] = { dur: d, speechEnd: last ? last[0] : d, pauses: pauses.map(([a, b]) => [+a.toFixed(3), +b.toFixed(3)]) };
}
writeFileSync(path.join(root, "tools/voice-timing.json"), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out));
