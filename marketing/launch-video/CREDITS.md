# Credits and licences - Varno launch film v1.1

## Music

- Source: generated locally by `tools/make-music.mjs` (deterministic synthesis: sine and triangle oscillators, seeded noise for the ticks; no samples, no loops, no third-party audio).
- Tempo 96 BPM, Am-F-C-G pad, a lift at 0:50 and a clean button at 1:25 in the 16:9 film; the 9:16 cut uses a shorter render of the same generator (`assets/music/bed-9x16.wav`, lift at 0:20, button at 0:40).
- Licence: original work made for this project, released as CC0 1.0 (public domain dedication); no attribution needed.
- The WAV beds are not committed; `node tools/make-music.mjs bed.wav 90 20 136 80` and `node tools/make-music.mjs bed-9x16.wav 46 8 64 35` rebuild them byte for byte.

## Voice

- ElevenLabs "George" (voice id `JBFqnCBsd6RMkjVDRZzb`, model `eleven_multilingual_v2`), recorded line by line into `assets/voice/vo-01.wav` to `vo-14.wav`.
- The account is on ElevenLabs' free plan, so the film is for non-commercial portfolio use and the build card carries the line "Voice: ElevenLabs".

## Type

- Archivo (variable, weights 300 and 600 used), SIL Open Font License 1.1, `assets/fonts/archivo.woff2`.

## Footage

- Every UI frame is a capture of this repository's own build (the Varno storefront and admin) on the isolated QA stack with a seeded demo database; product imagery is the project's procedural renders.
- The demo shopper "Maya Ellison" (maya.ellison@varno.test) is fictional.
- Tools: Playwright (paused-clock frame capture, `tools/capture.mjs`), ffmpeg, HyperFrames (HTML to video), GSAP.
- Sample store. Procedural models. Test-mode payments. No real customers, reviews, press or sales are shown.
