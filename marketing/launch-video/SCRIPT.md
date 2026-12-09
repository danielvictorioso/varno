# Varno launch film - script

Format: 16:9, 1920x1080 output, 72 seconds.
Source captures: browser at 1280 wide, one scene at 360 wide, from the local Docker stack (http://localhost:8088).
Capture setup: run `cp .env.example .env` and `docker compose up -d --build`, then sign in with a seeded user from `.env.example`.
Payments use the fake gateway, so the test card 4242 4242 4242 4242 succeeds.
Honest note for the voiceover and captions: the models are procedural stand-ins, not scans.

## Scene table

| # | Time | Screen to capture | On-screen text (max 7 words) | Voiceover | Transition |
| --- | --- | --- | --- | --- | --- |
| 1 | 0:00-0:04 | `/` at 1280. Scroll slowly from the top so the watch assembles from exploded parts. Hook: the first parts fly together in the first second. | Flat photos hide the watch. | You can't turn a flat photo. | Cut on the last part locking in |
| 2 | 0:04-0:09 | `/` at 1280. The watch settles beside the headline, the hands show local time, the seconds hand sweeps. | See the exact watch you are buying. | Varno shows you the exact watch you are buying. | Cut |
| 3 | 0:09-0:13 | `/c/:category` for Watches at 1280. The product grid reveals, then hover a card (lifts 2px) and click it. | Watches from $420 | Pick a watch. | Shared image transition into the product page |
| 4 | 0:13-0:22 | `/p/:slug` for the first watch at 1280. Click each finish swatch, then a dial, then change the strap. The signal marker slides, the price cross-fades, the model updates. | Finish, dial, strap. Live in 3D. | Change the finish, the dial, the strap. The model follows. | Hard cut |
| 5 | 0:22-0:29 | `/p/:slug` at 1280. Drag the 3D stage to rotate, scroll to zoom. The orange rotation hint ring fades after the first drag. | Turn it. Light it. | Turn it and zoom in before you buy. | Cut |
| 6 | 0:29-0:34 | `/p/:slug` at 360. Stage above the info, sticky add-to-cart bar visible. Swipe to rotate once. | Same view on your phone | It works the same on your phone. | Cut |
| 7 | 0:34-0:42 | `/p/:slug` at 1280. Click Add to cart. The button morphs into a tick, a thumbnail arcs to the header, the count rolls up, the drawer opens. Raise the quantity, then close and reopen the drawer from the header. | Free shipping over $250 | Add it. See the full price, with shipping, in the cart. | Drawer slides out to checkout |
| 8 | 0:42-0:50 | `/checkout` at 1280. Fill the address, choose standard shipping. The reservation timer sweep is visible beside the summary. | Stock held for 15 minutes | Checkout holds your stock for 15 minutes. | Cut |
| 9 | 0:50-0:54 | `/checkout` at 1280. Enter test card 4242 4242 4242 4242 and pay. | Test card, no real charge | Pay with a test card. | Cut on payment success |
| 10 | 0:54-0:58 | `/checkout/confirmation/:number` at 1280. The confirmation shows the order number (VR-100001 onward) and items. | Order confirmed | Order confirmed. | Cut |
| 11 | 0:58-1:03 | `/account/orders` at 1280. Open the order and show the status timeline. | Track every order | Track it from paid to delivered. | Cut |
| 12 | 1:03-1:08 | `/admin` at 1280, signed in as the seeded admin. Show the 30-day revenue chart and low stock, then the product editor with the live 3D preview. | Run the store from one dashboard | The admin sees revenue, low stock and a live 3D preview. | Fade to end card |
| 13 | 1:08-1:12 | End card on `--stage` ground: headline and one button reading Shop watches. | See the exact watch you are buying. | See the exact watch you are buying. Shop watches. | End |

Total: 72 seconds.

## Notes for the edit

- Sentence case on all text.
- Show the signal orange only on moving or live elements, as it appears in the app.
- Keep cursor movement slow and deliberate, and hide the cursor in scenes 1 and 2.
- Under the end card, add the small line: Sample store. Models are procedural stand-ins.
- No review counts, press quotes or customer claims appear anywhere in the film.
- Voiceover is optional. If it is dropped, the on-screen text carries every scene.
