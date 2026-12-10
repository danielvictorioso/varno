// Generates the music bed procedurally (no samples, no third-party audio): assets/music/bed.wav, 48 kHz stereo 16-bit.
// 96 BPM, Am-F-C-G pad, soft kick, ticking hats, a lift at 0:50 (bar 20), a riser before it, and a clean button at 0:85.
// Deterministic: a seeded LCG drives the noise. Run: node tools/make-music.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SR = 48000;
const BPM = 96;
const BEAT = 60 / BPM; // 0.625 s
const BAR = BEAT * 4; // 2.5 s
const [OUT_NAME = "bed.wav", DUR_ARG = "90", LIFT_BAR = "20", END_BEAT = "136", CALM_AT = "80"] = process.argv.slice(2);
const LIFT = +LIFT_BAR * BAR; // 50 s for the 16:9 film
const END = +END_BEAT * BEAT; // 85 s, the button
const DUR = +DUR_ARG;
const N = Math.round(DUR * SR);
const L = new Float32Array(N);
const R = new Float32Array(N);

let seed = 20261210;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
const hz = (n) => 440 * Math.pow(2, (n - 69) / 12); // MIDI note to Hz
const TAU = Math.PI * 2;

function put(t0, len, fn, gain = 1, pan = 0) {
  const s0 = Math.floor(t0 * SR), n = Math.floor(len * SR);
  const gl = gain * (pan <= 0 ? 1 : 1 - pan), gr = gain * (pan >= 0 ? 1 : 1 + pan);
  for (let i = 0; i < n && s0 + i < N; i++) {
    if (s0 + i < 0) continue;
    const v = fn(i / SR, i / n);
    L[s0 + i] += v * gl; R[s0 + i] += v * gr;
  }
}

const kick = (t, g = 1) => put(t, 0.32, (x, k) => Math.sin(TAU * (48 * x + 70 * (1 - Math.exp(-x * 28)) / 28)) * Math.exp(-x * 11) * (k > 0.97 ? (1 - k) / 0.03 : 1), 0.5 * g);
const tick = (t, g = 1, pan = 0) => {
  let p = 0;
  put(t, 0.05, (x) => { const w = rnd(); const hp = w - p; p = w; return hp * Math.exp(-x * 110); }, 0.16 * g, pan);
};
const clap = (t, g = 1) => {
  let lp = 0;
  put(t, 0.2, (x) => { lp += 0.35 * (rnd() - lp); return lp * Math.exp(-x * 26) * (0.6 + 0.4 * Math.sin(x * 400)); }, 0.3 * g);
};
const bass = (t, note, len, g = 1) => put(t, len, (x, k) => (Math.sin(TAU * hz(note) * x) + 0.25 * Math.sin(TAU * hz(note) * 2 * x)) * Math.min(1, x * 80) * Math.exp(-x * 3.2) * (1 - k * 0.2), 0.3 * g);
const pluck = (t, note, g = 1, pan = 0) => put(t, 0.5, (x) => (Math.sin(TAU * hz(note) * x) + 0.4 * Math.sin(TAU * hz(note) * 2.005 * x) + 0.15 * Math.sin(TAU * hz(note) * 3 * x)) * Math.min(1, x * 400) * Math.exp(-x * 9), 0.13 * g, pan);
function pad(t, notes, len, g = 1) {
  const att = 1.2, rel = 1.4;
  notes.forEach((n, j) => {
    const det = 1 + (j % 2 ? 0.0012 : -0.0012);
    put(t, len + rel, (x) => {
      const env = Math.min(1, x / att) * (x > len ? Math.max(0, 1 - (x - len) / rel) : 1);
      const f = hz(n) * det;
      const tri = (2 / Math.PI) * Math.asin(Math.sin(TAU * f * x));
      return (tri * 0.6 + Math.sin(TAU * f * x) * 0.4) * env;
    }, 0.035 * g, (j - 1.5) * 0.25);
  });
}

const CHORDS = [
  { root: 33, pad: [57, 60, 64, 69] }, // Am
  { root: 29, pad: [53, 57, 60, 65] }, // F
  { root: 36, pad: [55, 60, 64, 72] }, // C
  { root: 31, pad: [55, 59, 62, 67] }, // G
];
const ARP = [0, 2, 3, 2]; // chord tone indexes for the lift
const chordAt = (bar) => CHORDS[Math.floor(bar / 2) % 4];

// pad: two bars per chord, quieter before the lift
for (let bar = 0; bar < END / BAR; bar += 2) {
  const t = bar * BAR;
  if (t >= END) break;
  pad(t, chordAt(bar).pad, 2 * BAR - 0.1, t >= LIFT ? 1.5 : 1);
}

for (let b = 0; b * BEAT < END; b++) {
  const t = b * BEAT, bar = Math.floor(b / 4), inBar = b % 4;
  const lifted = t >= LIFT - 1e-6;
  const early = t < 2 * BAR; // an intro bar of ticks only
  const calm = t >= +CALM_AT - 1e-6; // end card: pulse thins
  const ch = chordAt(bar);
  // pulse: soft kick every beat after the first bar, ticks on every 8th
  if (!early || b >= 2) kick(t, calm ? 0.8 : lifted ? 1.15 : 0.85);
  tick(t + BEAT / 2, lifted ? 1.1 : 0.8, 0.25);
  tick(t, lifted ? 0.7 : 0.45, -0.25);
  if (lifted) { tick(t + BEAT / 4, 0.55, 0.35); tick(t + (3 * BEAT) / 4, 0.55, -0.35); }
  if (lifted && !calm && (inBar === 1 || inBar === 3)) clap(t, 1);
  // bass: root on beat 1, a pickup on the and of 2
  if (!early) { if (inBar === 0) bass(t, ch.root, BEAT * 1.5); if (inBar === 2) bass(t + BEAT / 2, ch.root + (lifted ? 12 : 0), BEAT, 0.8); }
  // arpeggio plucks after the lift, 8th notes
  if (lifted && !calm) for (let e = 0; e < 2; e++) pluck(t + (e * BEAT) / 2, ch.pad[ARP[(b * 2 + e) % 4]] + 12, 1, e ? 0.3 : -0.3);
  // a light pluck motif before the lift so the first 50 s are not only a pulse
  if (!lifted && !early && inBar === 0 && bar % 2 === 1) pluck(t + BEAT * 2.5, ch.pad[2] + 12, 0.8, 0.2);
}

// riser into the lift: filtered noise swell for the last bar before 0:50
{
  let lp = 0;
  put(LIFT - BAR, BAR, (x, k) => { lp += (0.05 + 0.5 * k * k) * (rnd() - lp); return lp * k * k; }, 0.35);
  kick(LIFT, 1.4);
}

// button: a clean chord hit at 0:85, short tail, then silence
{
  const t = END;
  kick(t, 1.6);
  [57, 64, 69, 72, 76].forEach((n, j) => put(t, 2.8, (x) => (Math.sin(TAU * hz(n) * x) + 0.3 * Math.sin(TAU * hz(n) * 2 * x)) * Math.min(1, x * 300) * Math.exp(-x * 1.9), 0.085, (j - 2) * 0.2));
  bass(t, 33, 2.4, 1.6);
  tick(t, 1.2);
}

// master: gentle tanh soft clip, 15 ms fade in, fade out after the tail
const out = Buffer.alloc(N * 4);
for (let i = 0; i < N; i++) {
  const t = i / SR;
  const fade = Math.min(1, t / 0.015) * Math.max(0, Math.min(1, (DUR - t) / 0.2));
  const l = Math.tanh(L[i] * 1.1) * fade, r = Math.tanh(R[i] * 1.1) * fade;
  out.writeInt16LE(Math.round(l * 30000), i * 4);
  out.writeInt16LE(Math.round(r * 30000), i * 4 + 2);
}
const header = Buffer.alloc(44);
header.write("RIFF", 0); header.writeUInt32LE(36 + out.length, 4); header.write("WAVEfmt ", 8);
header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(2, 22);
header.writeUInt32LE(SR, 24); header.writeUInt32LE(SR * 4, 28); header.writeUInt16LE(4, 32); header.writeUInt16LE(16, 34);
header.write("data", 36); header.writeUInt32LE(out.length, 40);
mkdirSync(path.join(root, "assets/music"), { recursive: true });
writeFileSync(path.join(root, "assets/music", OUT_NAME), Buffer.concat([header, out]));
console.log("wrote assets/music/bed.wav", DUR, "s");
