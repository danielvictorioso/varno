# Varno launch film v1.1 - script and storyboard

Purpose: a marketing film for Varno that doubles as a portfolio piece for the build, posted on social and a portfolio page.
Masters: 16:9 at 1920x1080 (84 s) and a 9:16 cut at 1080x1920 (45 s).
Voice: ElevenLabs "George" (warm British storyteller, voice id `JBFqnCBsd6RMkjVDRZzb`, model `eleven_multilingual_v2`, stability 0.5, similarity 0.75, style 0.2), chosen by the owner from three samples; about 150 words a minute, recorded line by line so each line can be retimed; no AI-announcer energy.
The key is read from the owner's user environment (`ELEVENLABS_API_KEY`) at render time and never written to the repo.
Licence: the account is on ElevenLabs' free plan, so the build card carries the line "Voice: ElevenLabs" and the film is for non-commercial portfolio use.
Music: a licence-free bed with a steady pulse near 96 BPM (a ticking, minimal electronic texture), ducked 10 dB under the voice, a lift at 0:50 and a clean button at the end.
Captions: burned in, sentence case, 2 lines max, 42 characters a line, bottom third on 16:9 and center-lower on 9:16, white on a 60% `--stage` box.
Source captures: the QA-passed v1.1.0 build on a clean demo database (seed only), browser at 1280 wide plus phone scenes at 390 wide, 60 fps, cursor slow and deliberate, hidden in scenes 1 and 2.
Honesty: Varno is a sample store, models are procedural stand-ins, payments run in test mode; the film never shows invented reviews, press or customer counts.

## Scene table (16:9 master)

| # | Time | Screen to capture | On-screen text (max 7 words) | Voiceover | Transition |
| --- | --- | --- | --- | --- | --- |
| 1 | 0:00-0:03 | Macro of the home hero: the exploded watch snaps together in under a second, seconds hand starts sweeping. | You can't turn a photo. | You can't turn a photo over in your hand. | Hard cut on the click |
| 2 | 0:03-0:08 | Product page stage, the watch rotating under the cursor, light rolling across the case. | Turn it. Light it. Know it. | So we built a watch store where you can. | Match cut on rotation |
| 3 | 0:08-0:15 | Swatches: finish, dial, strap; the signal marker slides, the price cross-fades, the model follows. | Every variant, live in 3D | Every finish, every dial, every strap renders live, exactly as it ships. | Cut |
| 4 | 0:15-0:22 | Collections index, then a story page scrolling: hero still, story text, the grid. | Collections with a story | Collections tell you why a piece exists, | Cut |
| 5 | 0:22-0:28 | Compare tray filling to three, then the compare table with "Show only differences". | Compare up to three | compare puts three side by side, | Cut |
| 6 | 0:28-0:33 | Strap guide, then a "Fits this watch" rail on a product page; tap a strap. | Straps that actually fit | and the strap guide only shows what fits your lugs. | Cut |
| 7 | 0:33-0:41 | Phone (390): heart a watch, add to cart, the tick and the count roll, checkout with the default address prefilled, test card. | Saved, added, paid | Save it, add it, pay. Your address is already there. | Swipe up |
| 8 | 0:41-0:49 | Order detail: tracking timeline with the live signal step, carrier and tracking number; Mailpit inbox showing the "Your order has shipped" email. | Track every step | Then follow it, checkpoint by checkpoint, with an email at every step. | Cut |
| 9 | 0:49-0:55 | Return request flow: pick an item, reason, submit; RT number confirmation. | Returns in three steps | Returns take three steps, not a support ticket. | Cut on submit (music lift) |
| 10 | 0:55-1:01 | Account area: profile, addresses, preferences switches, "Sign out everywhere". | Your account, your controls | Your account keeps addresses, preferences and security in one place. | Cut |
| 11 | 1:01-1:10 | Admin as staff: analytics range switch 30 days to 12 months, revenue line drawing in, top products. | The store, at a glance | Behind the counter, staff see the whole store at a glance, | Cut |
| 12 | 1:10-1:16 | Admin: upload a product image, build a collection, ship an order with tracking. | Upload, curate, ship | upload images, curate collections and ship, | Cut |
| 13 | 1:16-1:20 | Admin as admin: refund dialog ("Refund $120.00"), then the audit log row appearing. | Every change on record | while every refund and change lands in an audit log. | Cut |
| 14 | 1:20-1:24 | End card on `--stage`: the assembled watch, wordmark, line "Turn it. Then buy it." | Varno. Turn it. Then buy it. | Varno. Turn it, then buy it. | Fade |
| 15 | 1:24-1:28 | Build card (portfolio): "Full-stack build: ASP.NET Core 10, React 19, Three.js, PostgreSQL 17, Docker"; small line "Sample store. Procedural models. Test-mode payments. Voice: ElevenLabs." | Built end to end | (music button, no voice) | End |

Voiceover word count: about 170 words over 80 s of voice.

## 9:16 cut (45 s)

Scenes 1, 2, 3 (shortened to 5 s), 7, 8, 11, 14, 15, reframed to phone captures where they exist (7) and a centered crop of the desktop captures elsewhere, captions moved above the bottom safe area (250 px).

## Storyboard notes

Traits taken from the owner's two reference films (studied for rhythm and treatment only; nothing of theirs is reused):

- Structure: hook with a contrarian line and no logo before 3 s; problem 0:00-0:08 (about 10%); product reveal by 0:15; feature run 0:15-1:10 at one feature per 4-8 s scene; burst at about 80% of runtime (1:01-1:08, scenes 11-12 cut as 4-5 shots of 0.8-1.5 s on the music lift); end card held 5 s.
- Hard cuts only at scene boundaries; inside a scene, motion carries the shot (a slow camera drift, a 1.4-2x zoom into one UI region, floating cards).
- Field: the `--stage` graphite (#1A1F27) as the film's near-black ground, `--ground` mineral as the near-white type, and the signal orange as the single accent hue, used on the live element of each scene plus one soft glow behind the hero watch.
- UI capture framing: no raw browser chrome. Captures are rebuilt as floating panels (radius 8 like the app, the overlay shadow from 7.2), with an 8-14 degree perspective tilt on entry that settles flat, neighbouring panels blurred; an eased arrow cursor at 1.2x size; phone scenes in a plain flat device outline.
- Titles: two-part lines, light words plus one bold noun (for example "Every variant, live in **3D**"), Archivo only, two weights (300 and 600), headlines 6-8% of frame height, wordmark 13%.
- Kinetic type: words enter per word with a 4-frame stagger at 30 fps (8 at 60), a 12 px rise and fade; exit as a whole line in 8 frames.
- Numbers: only true counts from the seed (32 pieces, 4 collections), counted up in 0.8 s along a signal ring, then held 1 s.
- Captions: burned in at 3% of frame height, cut on voiceover phrase boundaries; every cut lands on a phrase end or a music beat.
- End card: the wordmark, the line "Turn it. Then buy it." and the build card, over a ghosted, blurred last scene.
- Avoid: logo intros, a second type family, raw screen recordings with browser chrome, sub-1 s cutting outside the one burst, stock faces, any claim or stat that the app cannot show.

- Pacing: cuts every 4-7 s, each cut on a motion beat (a click, a snap, a chart point), never on a still.
- Colour: the app's own palette; signal orange appears only on live elements, as in the product.
- Type for titles: Archivo, `wdth` 118, weight 500, sentence case, centered lower third; no animated kinetic-type gimmicks beyond a 320 ms rise.
- Camera: slow 3-6% push-ins on desktop captures; phone scenes framed in a plain device outline, no glossy mockups.
- Audio: voice at -16 LUFS integrated for social, music bed at -26 LUFS under voice; subtle UI clicks from the captures, no whooshes.
- Deliverables: `marketing/launch-video/varno-launch-v1.1-16x9.mp4`, `varno-launch-v1.1-9x16.mp4`, `captions.srt`, and the voice lines as WAV in `assets/voice/`.
