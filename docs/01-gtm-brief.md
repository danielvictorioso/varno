# GTM Brief

Owner: `studio-gtm` Mode A (Sprint 0)
Status: Locked 2026-12-09
Sources: `docs/research/market.md` (read 2026-12-09); every figure below cites it, and nothing here is invented.

## 1. Verdict

Marketable as a sample of a design-led DTC watch label: premium shoppers abandon when they cannot inspect the piece (60% in a London Dynamics poll) and when costs appear late (about 48%, Baymard via eMarketer), and luxury carts are abandoned at 81.4% (Dynamic Yield via eMarketer).
The store answers both with a 3D viewer that shows the exact configuration and all-in pricing before checkout.
Biggest risk: the 3D models are procedural stand-ins, not scans of real products; a real label would replace them with its own CAD-derived models.

## 2. Ideal Customer Profile (ICP)

- Who: a design-aware buyer, 28-45, buying a first or second "considered" watch in the $400-$1,500 band, or a strap or leather piece to go with one.
- Trigger: they found the label through a review or a friend and want to know how the watch looks in the finish and strap they would actually choose.
- Current workaround: flat photos of one configuration, YouTube reviews, forum wrist shots, then a slow decision or a return.
- Where they are: watch forums and subreddits, YouTube reviewers, Instagram wrist-shot accounts, newsletters such as Hodinkee and Worn & Wound.

## 3. Competitors

| Competitor | Type | Price | Strength | Gap we exploit | Source |
| --- | --- | --- | --- | --- | --- |
| Christopher Ward | Direct (premium DTC) | from about 350 GBP | 60-day returns, 60-month warranty, about 28,400 Trustpilot reviews | Reviewers report return labels that were not prepaid | christopherward.com returns page; Trustpilot |
| Baltic | Direct (microbrand) | about $950-$1,900 | Design reputation, published warranty | 14-day returns | baltic-watches.com returns and warranty |
| Nodus | Direct (microbrand) | about $525-$875 | Value, transferable warranty | Returns terms not found on the brand site | noduswatches.com warranty; Time+Tide shop |
| Monta | Direct (premium microbrand) | from about $1,850 | Finishing | 7-day returns, buyer pays return shipping | montawatch.com returns |
| Studio Underd0g | Direct (design-led) | about $825-$1,100 | Playful voice, drops | Terms vary by dealer | Time+Tide shop |
| Nomos Glashuette | Indirect (premium independent) | about 1,000-3,000 GBP core | Duty-paid free shipping, many payment methods | 14-day returns | nomos-glashuette.com |
| Forums and YouTube | Do nothing / workaround | free | Real wrist shots | Only the configurations someone filmed | market.md section 3 |

Product-page craft (3D, 360, configurators) at these brands is unverified (their sites did not load for the researcher), so no claim is made that competitors lack 3D.

## 4. Positioning & Messaging

- **Store name:** Varno (one web search found no watch brand by this name; a trademark and domain check is still required before real use).
- **Positioning statement:** For design-aware buyers choosing a considered watch online, Varno shows every piece in 3D in the exact finish, dial and strap you pick, with the full price and plain terms up front, so you can decide with confidence and without a return.
- **Headline:** See the exact watch you are buying.
- **Subhead:** Turn it, light it and change its strap in 3D before you add it to your cart. Free shipping over $250, 30-day returns, 2-year warranty.
- **Primary CTA:** Shop watches.
- **Proof points:** the configurator itself (demonstrated, not claimed); all-in price with shipping shown in the cart before checkout; guest checkout; prepaid returns stated on every product page.
- Banned in copy: "seamless", "revolutionary", "luxury redefined", invented review counts, invented press quotes.

## 5. Signup & Onboarding Psychology

- Guest checkout is the default; Baymard data puts forced account creation at 18% of abandonment.
- Account creation is offered after payment on the confirmation page ("Save your details for tracking"), plus a normal register link in the header.
- Registration asks for email, password and display name only.
- Aha moment: the first rotation of the 3D model in the chosen configuration; activation metric: product page visitors who change a variant and rotate the model.
- Returning visit hook: order tracking timeline and new drops on the home page.

## 6. SEO & Site Architecture

- Primary keywords (intent): "automatic watch under 1000" (commercial), "39mm field watch" (commercial), "leather watch strap 20mm" (transactional), brand plus model names (navigational).
- AI-search angle: specs as a definition list in plain HTML on each product page, consistent units (mm, m), and Product structured data with price and availability.
- Page map: `/` home, `/c/:category` catalog, `/p/:slug` product, `/search` (Sprint 2), `/cart`, `/checkout`, `/orders/:number`, `/account`, `/account/orders`, `/signin`, `/register`, `/admin/*` (Sprint 2, noindex).
- Server-rendered meta is out of scope for the SPA sample; titles and descriptions are set per route.

## 7. Pricing & Packaging

- Watches $420-$1,450, straps $45-$140, cases and leather goods $65-$240 (a working band recommended in market.md, positioned inside the observed $500-$1,900 microbrand range).
- Shipping: standard $12, free at $250 and above; express $28.
- Returns 30 days, prepaid label; warranty 2 years (the market norm in market.md; 60 days or 5 years would be a costed upgrade).
- Prices include tax in the sample (tax line shows $0); a real launch would add tax calculation.

## 8. Sprint Phasing

All approved full-vision features are kept; they are only ordered here.

### Sprint 1 - `v0.5.0` - Core Engine & Design System Foundation

The buy loop end to end: design system and shell, catalog by category, product page with the 3D viewer following the variant, cart with drawer and guest-to-account merge, accounts, Stripe checkout with stock reservation, confirmation, order history and detail.

### Sprint 2 - `v1.0.0` - Complete Feature Set, Edge Cases & Launch

Search, filters and sort; verified reviews and ratings; the admin dashboard (products, variants, stock, orders, review moderation); the home 3D hero and curated collections; full motion polish; edge-case hardening; launch copy and video.

| Feature | Sprint | Why here |
| --- | --- | --- |
| F-01 Design system and shell | 1 | Every screen depends on it |
| F-02 Catalog by category | 1 | Entry to the loop |
| F-03 Product page with 3D viewer | 1 | The differentiator and the top abandonment fix |
| F-04 Cart | 1 | Core loop |
| F-05 Accounts | 1 | Order history and merge need it |
| F-06 Checkout with Stripe | 1 | Core loop |
| F-07 Orders and tracking | 1 | Closes the loop |
| F-08 Search, filters, sort | 2 | Catalog of 14 is browsable by category in S1 |
| F-09 Reviews | 2 | Needs paid orders from S1 to exist |
| F-10 Admin dashboard | 2 | S1 runs on seed data |
| F-11 Home 3D hero | 2 | S1 home is a still hero plus featured grid |
| F-12 Motion polish, hardening, launch | 2 | Final sprint |

## 9. Launch Channels & First 100 Users

- Watch subreddits and forums: a build log post on the 3D configurator; metric, product page visits from the post.
- Two or three independent YouTube reviewers: send the configurator link; metric, variant-change rate from those visits.
- Instagram wrist-shot accounts: short screen recordings of the 3D viewer; metric, profile clicks to product pages.
- Success for the sample: the launch video and a working live demo, not revenue.
