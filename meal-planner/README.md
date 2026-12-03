# Meal Planner for Two

A weekly meal planner for two people with different calorie and macro targets. **No API keys or paid services required.**

- **Separate targets for each person.** Set calories, protein, carbs and fat for each of you, or pick a preset.
- **Shared meals, separate portions.** You both eat the same recipe, and each portion is scaled to that person. Every recipe shows what goes on each plate and how much to cook in total.
- **Options for every meal.** Each slot comes pre-selected (★) with the next-best fits plus every other recipe. Meals you pick by hand stay put (📌) when you rebuild.
- **Budget slider ($60–$400/week).** A lower budget reuses ingredients and favors cheaper proteins. A higher budget adds variety and gets closer to your protein targets.
- **Real store prices.** Target, Walmart, Aldi and Kroger-family stores near your ZIP, plus your own price book for *any* store (from scanned receipts or prices you type in). **Compare stores** shows which one is cheapest for your week.
- **TikTok → recipe, all on your computer.** Paste a link. The app downloads the video, reads the caption, transcribes the voiceover and reads on-screen text. It then writes a recipe with gram amounts and macros that you can add to your plan.

## Quick start

```bash
cd meal-planner
npm install
pip install -U yt-dlp faster-whisper   # TikTok download + speech-to-text
npm start                              # → http://localhost:3000
```

Also install **ffmpeg** and **Tesseract OCR**, which read video frames and receipts:

| | ffmpeg | Tesseract |
| --- | --- | --- |
| Mac | `brew install ffmpeg` | `brew install tesseract` |
| Windows | `winget install ffmpeg` | `winget install UB-Mannheim.TesseractOCR` |
| Linux | `sudo apt install ffmpeg` | `sudo apt install tesseract-ocr` |

Everything else is optional; see `.env.example`.

## On your phone

Start the app on your computer with `npm run start:mac`, which also keeps your Mac awake. The terminal prints a link and a QR code. With your phone on the **same Wi-Fi**, scan the QR code with the camera and the app opens. The **📱 Use on phone** button in the app shows the same code. On first launch, macOS may ask whether "node" can accept incoming connections: click **Allow**.

- **Install it like an app.** iPhone: in Safari tap Share → **Add to Home Screen**. Android: Chrome ⋮ → **Add to Home screen**. It opens full-screen, with tabs along the bottom.
- **Keep others out.** Set `APP_PASSWORD=…` in `.env`. Each phone asks for it once.
- **Share TikToks straight to it.** On iPhone, make a one-time Shortcut ("Add to Meals") that opens `http://<your-mac>.local:3000/share?url=` + the shared link; step-by-step instructions are under 📱 Use on phone. On Android, the app shows up in the share menu once it's installed over HTTPS (next point).
- **Away from home.** Install [Tailscale](https://tailscale.com/download) (free) on the Mac and the phone, signed in to the same account, then run `tailscale serve --bg 3000` on the Mac. Open the `https://<mac-name>.<tailnet>.ts.net` address it prints on your phone, from anywhere. Over HTTPS, the app also remembers your last plan and grocery list when you lose signal in the store, can use your location to find stores, and gets the Android share target.

Your phone needs the Mac to be awake and running the app. Recipes, prices and plans are stored on the Mac.

## Recipe maker (no API key)

The import screen tells you which engine it's using. It picks the best one available:

1. **Local AI via [Ollama](https://ollama.com)** (recommended, free, private). Install Ollama, run `ollama pull qwen2.5:7b`, and leave it running. The app finds it automatically. A 7–8B model needs about 8 GB of RAM; on smaller machines use `qwen2.5:3b` or `llama3.2:3b` (set `OLLAMA_MODEL`). An import takes about 30 s to 2 min on a laptop.
2. **Built-in parser** (always available, nothing to install). It uses pattern matching to read amounts like "2 tbsp honey", "1 ½ cups oats" or "half a cup of heavy cream" from the caption, on-screen text and speech. It converts them to grams with real cup weights for each ingredient, and handles cooked-vs-dry rice and pasta. It works well when the caption or overlays list the ingredients. It's weaker when the creator only says things loosely ("a little bit of this"), and it can only name steps that are written or spoken plainly.
3. **Claude**, only if you add `ANTHROPIC_API_KEY` later. It also looks at the video frames directly.

Whichever engine is used, nutrition and prices for recognized ingredients come from the app's own database, not the AI. Anything the engine had to guess (servings, unstated amounts) is listed for you to check before saving.

**How it reads a video:** `yt-dlp` downloads the video, caption and any subtitles. If there are no subtitles, Whisper transcribes the speech locally. `ffmpeg` grabs 24 frames and Tesseract reads on-screen text from them, because many creators show amounts as overlays and never say them. If a link won't download, upload the saved video or paste the caption.

## Camera (barcodes, meal photos, eating out)

Switch it on under the dashboard's Experimental tab (`camera`). The camera button in the header opens three tabs:

- **Scan**: point the camera at a barcode (or type the digits). The product comes from [Open Food Facts](https://world.openfoodfacts.org), which gets only the barcode. Pick which ingredient it is, mark it as in the kitchen, and optionally save the price, package size and store to the price book. Phones without the built-in `BarcodeDetector` (iPhone Safari) use ZXing, vendored at `public/vendor/zxing.min.js` from `@zxing/library` (Apache-2.0, see `zxing.LICENSE`).
- **Meal photo**: a local vision model guesses the foods, portions, calories and macros; you edit the list and log it as an extra meal.
- **Eating out**: photograph a menu or paste its text. Tesseract reads the photo, the local text model estimates each dish, and the app ranks them against what's left of today's calories and protein. Restaurant portions are floored at typical chain-restaurant sizes because small models guess low.

Photos never leave the computer. It needs a vision model in Ollama: `ollama pull qwen2.5vl:3b` (3.2 GB; set `OLLAMA_VISION_MODEL` to use another). On an 8 GB Mac a meal photo takes about 45 s to 1½ min (longer when the model first loads). The photo model lists the foods in plain words, then writes the numbers; common cooked foods use USDA values. Barcode nutrition shows the label's serving size first. Recipe imports never use the vision model. All numbers are estimates.

## Store prices (no API key)

Pick a chain under **Groceries → Where are you shopping?**, enter your ZIP, and choose a store.

| Source | How | Accuracy | Reliability |
| --- | --- | --- | --- |
| **Your price book** | Scan a receipt photo, or tap ✎ on any list item | Exactly what you paid, at any store | Always works |
| **Target** | Reads target.com's own product search | Prices for the store you pick | Unofficial; may break |
| **Walmart** | Reads walmart.com search pages | Pickup prices for your ZIP | Walmart often blocks it |
| **Aldi** | Reads aldi.us product search | Regional prices | Experimental |
| **Kroger family** | Official API (free keys at developer.kroger.com) | Store shelf and sale prices | Stable |

**Price order for each item:** your price book first (entries less than 4 months old), then the store's website price, then the app's national estimate. Each price on the list is labelled **yours**, **live** or **est.**

**Receipts** work for any store: Costco, Publix, H-E-B, Trader Joe's, a local market. Choose the store (or "Another store" and type its name), then upload a photo under **🧾 Your prices**. The app reads each line, expands receipt shorthand ("GV 2% MLK 1/2GAL" → milk, half gallon) and suggests the matching ingredient. You confirm the matches, then save. A few receipts from your usual store give you a price list that's exactly right.

**Compare stores** prices your week's list at the nearest store of each chain plus every store in your price book. The column of real prices shows how much of each total is real versus estimated.

**If a store site stops working.** Target, Walmart and Aldi don't offer public price APIs, so the app reads the data their own web pages use. They can change it or block automated requests at any time. When that happens, the list says so, falls back to your price book and estimates, and stops sending requests to that store for the rest of that list. For Walmart, you can set `WALMART_BROWSER=1` after `npm i playwright && npx playwright install chromium` to load pages in a real browser, which gets blocked less often. Reading store websites may be against their terms of use, so keep it to personal use. Turn any source off with `DISABLE_TARGET=1` and similar settings.

## How it works

```
lib/                     shared by browser and server
  ingredients.js         138 ingredients: USDA macros per 100 g, aisle, typical package + price
  recipes.js             131 recipes (41 original + 90 from the chef team), one base serving each, in grams; each rated skill 1–3, activeMin, totalMin
  chefs/                 the chef team: grill, mediterranean, latin, asian, plant, prep (recipes + style, tips, swaps)
  diets/                 the nutrition team's diets: carnivore, keto, paleo, mediterranean, vegan, high-protein
  nutrition.js           general nutrition: fiber data, daily targets, nutrient density (NRF9.3), dayStats / nutritionPenalty / dayNotes
  protein.js             whole-food protein sources and quick top-ups that fit each diet (proteinTopUps)
  units.js               amounts → grams: quantities, units, cup weights, ingredient matching
  planner.js             planning, portion scaling, daily totals, shopping list
server/
  index.js               HTTP server + JSON API
  tiktok.js              yt-dlp → captions/Whisper → frames → OCR → recipe engine
  recipe/                parser.js (offline), ollama.js (local AI), schema.js, ocr.js
  stores/                pricing.js (package math), target/walmart/aldi/kroger.js,
                         pricebook.js, receipt.js, index.js (registry + compare)
public/                  the web app (no build step)
tests/                   node --test
data/                    your recipes and price book (created on first save, not committed)
```

**Planning.** Each meal gets a share of each person's daily calories (breakfast 25%, lunch 30%, dinner 35%, snack 10%). A first pass fills the week slot by slot, scoring each recipe on:
- how closely its protein/carb/fat balance fits everyone (missing protein counts most)
- the extra money it adds to the grocery list, given what's already in the cart
- variety: the same meal again (worse the more often, and two days running), the same main protein or base (rice, oats, bread…) again, the same food twice in a day, and last week's meals

Then a few swap rounds try other recipes in each slot, and trade two days' recipes for the same meal, keeping any move that makes the whole week better (the week score also counts each day's total protein, nutrition, nutrient density and cooking difficulty). A second start at the chosen cost weighting is kept if it scores better. If the shopping list (whole packages) is over budget, it plans again with more weight on cost; when nothing fits, it takes the most varied of the cheapest weeks that still make every picked recipe. Some ingredient reuse is deliberate: it's how a tight budget works.

**Diets and nutrition.** A member can pick one diet (setup / desk, or the Build my week pop-up). Each diet in `lib/diets` was researched and written by an AI specialist (sources in each file): which food groups it allows or denies, per-serving rules (net carbs, protein share), daily limits, soft caps, a default macro split (one tap applies it), guidance and cautions. The planner only uses recipes the diet allows (`dietAllows`), nudges toward its preferred food groups, and penalises going over a daily net-carb cap. `lib/nutrition.js` scores every planned day for everyone (fiber, vegetables, fruit, added sugar, protein, whole grains, packaged food, calorie floor), switching off targets a diet can't meet; its notes show under each day. Ingredients carry food `groups` (the shared language) and `fiber`. The team brief and checker: `docs/team/BRIEF.md`, `node scripts/team-check.mjs <file>`. Round two added carnivore breakfasts, vegetable-forward keto, paleo snacks and 8 high-protein recipes, and capped packaged food at 15% of any recipe. Coverage: carnivore 16, paleo 33, keto 36, vegan 28, high-protein 96. Thin spots: high-protein + vegan together, and quick keto/carnivore (on Easy those diets still use some longer recipes). When a day falls 12 g or more short on protein, its notes suggest diet-friendly top-ups.

**Build my week** (both layouts) opens a pop-up before every build: budget, days, meals, vegetarian, **Macros** (Flexible, or **Strict · fitness**: each day's protein and calories held within a few percent, protein overshoot counted too), **Cooking** (Easy: skill 1, ~15 min hands-on, 30 min total; Moderate: skill ≤2, 30 min hands-on; Any; soft limits, make-ahead counts half; the fit line says how many meals went past the level), **Variety** (Save money / Balanced / Mix it up), **Foods this week** (tap a food once to work it in, twice to skip it; search any food), and **Make these this week** (pick recipes, or take a suggestion: your own imports first, then meals you didn't have last week). Picked recipes are always made. The choices are kept in `state.weekPrefs`; a new week clears the picks. The big Build my week card shows on a first visit and again once the week has run its course (`plan.builtAt`); Rebuild / Re-fire stay small. `public/buildweek.js`, `lib/planner.js`.

## iPhone shortcut (Just me)

On an iPhone, in TikTok: **Share → Save video**. In the "Share to" pop-up TikTok shows next, tap **More → Meal Planner**. The recipe opens in the planner. A saved video shared from Photos works too.

- **Install:** one iCloud shortcut link for everyone. The Phone sheet's **Add the Meal Planner shortcut** opens it, and you tap Add Shortcut.
  - **Making the link (owner, once per planner address):** open `/shortcut/meal-planner.shortcut` on the Mac, add it, then in Shortcuts right-click → Share → Copy iCloud Link. Paste it into the owner box in the same sheet. It's saved as the `SHORTCUT_LINK` setting.
  - The server builds that file for its own address and signs it with `shortcuts sign --mode anyone` (`server/shortcut.js`).
- **How it signs in without a key:** the shortcut POSTs the shared video to `/api/shortcut/drop` (no sign-in), which keeps it under a one-time code for 15 minutes. The shortcut then opens `/claim/<code>` in Safari, where the member's own session turns it into their import and deletes the drop.
  - Signed out, the pickup is kept through sign-in (`mp_share` cookie).
  - Unclaimed drops are deleted after 15 minutes.
  - The drop door takes only MP4/MOV files, 30 an hour per address.
- **Nothing downloaded from TikTok:** the video is TikTok's own saved file, picked by the member. The shortcut only takes video files, so it never appears for a link.
- **Credit:** the creator's @name is read from TikTok's watermark in the on-screen text (the local-AI engine does this).
- **Also:** when a TikTok link download fails, the server updates yt-dlp (at most once a day) and retries.

Switch: `shortcut` on the dashboard's Experimental tab.

## Recipe Ears (Chrome extension, Just me)

`extension/` is a Chrome extension for TikToks that won't download. Play the video in Chrome, click the Recipe Ears
icon (Alt+Shift+T), click again when it has said everything. It hears the tab's sound quietly (Silent mode, on by
default, also mutes the tab when done), reads the caption and creator from the page, and sends one 16 kHz WAV to
`POST /api/tiktok/audio?url=&text=&author=` here. The planner reads the words with Whisper on the Mac and makes the
recipe through the normal import queue (same daily limit), credited to the TikTok link. Nothing is downloaded from
TikTok and no outside service hears the sound. The extension then opens `/?job=<id>` to show the progress and save screen.

- Install: chrome://extensions → Developer mode → Load unpacked → pick `extension/`. Sign in to the planner in the
  same Chrome. The planner address is on the extension's settings page (staging :8443 by default).
- Behind the `ears` switch (dashboard → Experimental), Just me. Recording a playing video is a gray area under
  TikTok's terms: this is for personal use, and a public version would need TikTok's permission.

## Remix and the recipe book

Every meal has a **⟳ Remix** button: swap with another day, pick a recipe that uses what's already in the kitchen, or **create something new** from the leftovers.

Creating goes through the chef's recipe book (`server/recipe/cookbook.js` and `book-more.js`): 148 dish blueprints across 47 cuisines and styles (34 breakfasts, 67 lunches, 88 dinners, 23 snacks: fried rice, bibimbap, chana masala, enchiladas, souvlaki, risotto, shepherd's pie, shakshuka, chia pudding…) with each part's ingredient options, per-serving amounts, method and a chef's tip.
1. The book finds the dishes the kitchen can actually make and fills them with real ingredients in sensible proportions.
2. The local AI (`server/recipe/chef.js`) reads the best three pages, picks one, names it and rewrites the method.
3. A checker keeps only the parts of the AI's answer that stay true to the page: no invented ingredients, no changed amounts or temperatures, no dropped main ingredients, no "Roasted" on a no-cook dish. Everything else comes from the book, so it works even with Ollama off.

To teach the chef a new dish, add a page to `MORE` in `book-more.js`; the tests check that every dish is cookable and its steps read cleanly.

## Design

The mascot is a glossy sphere in the account button (`public/sphere.js`): it rolls on the spot to face your finger or pointer, with your initial printed on its front, hops when tapped and glances around when idle. Reduced-motion turns the following off.

The look comes from the Atlas design system. `public/atlas/` holds copies of its tokens, components and helpers (from the `atlas-design` skill's `dist/` and `components/`). Re-copy them there after changing the skill. The app uses the **Almanac** palette by day and **Almanac Night** in dark mode. `public/styles.css` only adds layout, built from those tokens. Each screen has one hero number: the week's grocery cost, the list total, or the recipe count. Copper (mustard at night) is kept for what's live or tappable. Icons are line icons from `public/icons.js`, not emoji.

Layout and colours are two separate choices, made with the palette button in the top bar or by link: `/?layout=tracker|signal|panel|poster|console&colors=almanac|lichen|stroll|cinnabar`. Both are saved to the account (`users.look`, `public/look.js`), so they follow the member through sign-outs and onto new devices until they pick another; each device also keeps its last look so pages open without a flash. The five layouts are the bible's screen patterns: tracker home, signal grid, instrument panel, gallery list and control screen. Each alternate layout is one stylesheet in `public/designs/` built only from tokens, so any layout works with any colours. Almanac and Cinnabar switch to their night palettes in dark mode, Lichen is always dark and Stroll is always light. Older `?design=almanac|lichen|stroll` links still open their original pairings.

**Kitchen Pass** (`/pass`, or "Kitchen Pass" in the picker) is a complete redesign of the whole interface, not a restyle. It treats the app as a working kitchen:
- **Pass:** the week as order tickets clipped to a rail, with the next meal's time as the hero and a protein/carbs/fat "plate" for each person.
- **Desk:** targets and budget as a mixing desk. Each person is a channel strip with a calorie fader and macro knobs, and the budget is a master knob.
- **Receipt:** groceries as a printed till receipt under a register display.
- **Card box:** recipes as index cards with a label-maker search.
- **Printer:** TikTok imports print out of a ticket printer.

Kitchen Pass shares the account, saved plan, recipes and server with the classic layouts, works with all four colour schemes, and lives in `public/pass.html`, `pass.css` and `pass.js`.

## Sign-in, terms and tracking

- **Email sign-in links** are sent from your Gmail. Turn on 2-Step Verification, make an app password at myaccount.google.com/apppasswords, and paste it with your Gmail address on the owner-only **/setup** page (or set `GMAIL_USER` and `GMAIL_APP_PASSWORD` in `.env`). Members can then add an email from their account menu and sign in anywhere. Resend still works if `RESEND_API_KEY` and `EMAIL_FROM` are set.
- **Continue with Google**: in Google Cloud, create an OAuth client (web application) with the JavaScript origin and redirect URI that /setup shows, then paste its ID and secret there. Google One Tap then offers "Continue as …" on the sign-in and invite pages by itself and signs returning members straight in (not right after they sign out). Members can also connect Google from their account menu.
- **Terms**: everyone accepts the Terms of use (`/terms`, which includes the not-health-advice disclaimer) once per version, in `TERMS_VERSION` in `server/auth.js`. There is no offers switch on that screen: personalized offers start **on** for new members when they accept (off if they said no before, or their browser sends Global Privacy Control), and the only switch is in the account menu.
- **Progress** (the classic Progress tab, or the Logbook in Kitchen Pass) lets members log meals eaten, weight and weekly grocery spending, and shows price changes at their stores. It's their own data: never used for ads, and included in "Download my data".
- **Owner dashboard** (`/dashboard`) shows app usage, ad data from opted-in members, and grocery spending, all as aggregates. Nobody's meals, weight or spending is shown on its own.

## Ordering for delivery or pickup

The grocery list (and Kitchen Pass's receipt) has an **Order it** panel:
- **Instacart** sends the list to an Instacart shopping-list page, where the shopper picks almost any local store, then delivery or pickup. Add an API key from dashboard.instacart.com on /setup. A development key uses Instacart's test server, a production key places real orders.
- **Walmart** fills the shopper's Walmart cart in one tap using Walmart's add-to-cart link (`walmart.com/sc/cart/addToCart?items=ID_QTY,…`). No key is needed, but the list must be priced at Walmart. Pickup or delivery is chosen at Walmart's checkout.
- **Kroger family** fills the member's own Kroger cart for pickup or delivery through Kroger's cart API, after they connect their Kroger account. Add free keys from developer.kroger.com, with the Cart, Locations, Products and Profile API products (`product.compact`, `cart.basic:write`, `profile.compact`) and the redirect URI that /setup shows. The same keys also turn on Kroger-family prices.

Checkout and payment always happen on the store's own site; the app never handles payment.

**Costco, Harris Teeter, Aldi and Food Lion** (`lib/shop-links.js`, `server/stores/{costco,harristeeter,aldi,foodlion}.js`):
none has a public price feed (Aldi's `api.aldi.us` shut down when aldi.us moved onto Instacart in March 2026; Costco,
Food Lion and Harris Teeter block automated requests), so they're priced from your receipts plus estimates. Harris
Teeter switches to exact shelf prices through the Kroger API once Kroger keys are added. "Order it → Shop at" lists every
pickup and delivery route each store has (own site, Costco Same-Day, Instacart, DoorDash, Uber Eats, Costco.com 2-Day);
routes with item search open a shop-along sheet with a Find link per item, and the rest copy the list and open the store.

**Fill my cart** (Food Lion, Aldi, Costco Same-Day; `public/fill.js`): a bookmark the member installs once (Order it →
Fill cart shows how, for desktop, iPhone and Android). Fill cart packs the list into the store's address
(`#mpfill=<base64url JSON>`, built by `fillCode` in `lib/shop-links.js`) and copies it to the clipboard too, then opens
the store; tapping the bookmark there searches each item, picks the plainest close match (store brands first, no
lookalikes, nothing rather than a wrong item), and adds it all to the member's own cart using the site's own requests.
The whole filler lives inside the bookmark, because Costco's page blocks requests to any site it doesn't know. It's
unofficial: a store redesign can break it, so every store fails with a clear message, and bumping `VERSION` in
`fill.js` makes the app ask members to replace their bookmark. Costco gets one of each bulk pack.

**Ordering terms.** Before any ordering feature is used, members accept separate Ordering & cart filler terms
(`/terms/ordering`, `ORDER_TERMS_VERSION` in `server/auth.js`): stores are separate companies, check the cart before
paying, and the bookmark is the member's own tool, used at their own risk. The server refuses ordering requests until
they're accepted. Have a lawyer review this wording before charging or advertising.

## The tour video

New members see a "Take the tour" card right after they join and accept the Terms. It plays a 100-second vertical intro, offered once per device, and anyone can rewatch it from the account menu. The video file is too big for git, so it lives on the server's disk at `public/media/intro.mp4`, with its poster at `public/media/intro-poster.jpg`. If the file is missing, the card simply doesn't appear. The server streams `/media/` files with HTTP range requests, which iPhones need for video. They are public (no sign-in), because the iPhone media player often leaves out the sign-in cookie; keep nothing private in `public/media/`. The video project itself is in `~/3d/meal_planner_video/`.

## Staging (try ideas before members see them)

A second copy runs beside the live app with its own data, its own sign-in cookie and a purple STAGING tag:
https://<your host>:8443 (port 3001, Tailscale Funnel on 8443). It lives in a separate git worktree on the
`meal-planner-staging` branch, so changes land there first. When they look right, `scripts/staging.sh ship`
merges them into the live branch, pushes and restarts the live app. See the top of `scripts/staging.sh`.
Set `CHANNEL=staging` and `COOKIE_NAME=mp_sess_staging` in the staging copy's `.env`.

**Experimental tab.** The owner dashboard (`/dashboard#experimental`) links to the staging copy and has a switch for each
new feature: *Off*, *Just me* (only the owner's account sees it, so you can try it in the real app) or *Everyone*.
New features start as *Just me*. The switches live in `server/features.js` (sphere mascot, more stores, Fill my cart,
shared Tables); the server checks them too, not just the screens.

## Tests

```bash
npm test
```

GitHub Actions runs the same checks (syntax check + tests on Node 24 and 26) on every push that touches `meal-planner/` (`.github/workflows/meal-planner.yml`).

52 tests cover:
- the planner and remix (kitchen stock, swaps, ranking, leftovers)
- the recipe book (every dish cookable, savoury lunches and dinners, vegetarian) and the chef's checks
- amount parsing and the offline recipe parser
- receipt reading
- package-size math
- each store's response format (recorded samples) and the blocked-site fallback
- the Ollama and Claude request handling (stubbed)

The live store websites and a real Ollama model weren't reachable from the environment this was built in. Test those on your machine; the first Groceries → Compare stores run shows which sources work in your area.


## Accounts and sharing

The app has real accounts. Everyone gets their own targets, plan, saved recipes and price book; plans sync between their devices.

- **Invite a friend:** account menu (your initial, top right) → *Invite a friend* → share the link. It works once, for 14 days. Your friend picks a name and is in.
- **Shared Tables:** account menu → *Your Table* → *Invite a partner* or *Invite view only*. Everyone at a Table shares the head's week, recipe book, prices and food log. The head picks, per person, who can change the week, add recipes, order groceries and log for everyone, and which person in the plan they are. View-only members (good for kids) see the week and log their own meals. A member's own plan is kept and comes back if they leave. Changes sync when the app is opened again; the newest save wins. See `server/tables.js`.
- **Another device:** account menu → *Create sign-in link* (one-time, 30 minutes).
- **Owner:** the first account. Signs in with `APP_PASSWORD`, sees *Members* and can remove people.
- **Email links and Google sign-in** turn on when their keys are in `.env` (see `.env.example`).
- **TikTok imports** wait in a queue (`IMPORT_CONCURRENCY` at a time) with a daily limit per person (`IMPORTS_PER_DAY`).
- **Data:** `data/app.db` (SQLite). A copy is saved to `data/backups/` once a day; the last 14 are kept.

## Privacy and ads

- Personalized ads are **on by default (opt-out)** since terms version 2026-12-01.2: new members start with it on and can turn it off in the account menu; an earlier no is kept. Before showing ads to people in the EU/UK, switch back to opt-in there (GDPR needs an active yes). Only people with it on have activity recorded (`events` table: plans built, stores used, recipes saved, imports). Calorie, macro and other health details are filtered out and never recorded for ads. Saying no deletes what was recorded.
- Everyone can **download their data** and **delete their account** from the account menu. The privacy notice is at `/privacy`; set `PRIVACY_CONTACT`.

### Before adding an ad network (e.g. Google AdSense / Ad Manager)

Ad networks only serve public websites, so this needs the app to be public first:

1. Public hosting with your own domain and HTTPS (Tailscale Funnel or a cloud host), with `PUBLIC_URL` set.
2. Apply to the network; add its script and an `ads.txt` file.
3. A cookie/consent banner that meets Google's consent rules (a certified consent tool for EU/UK visitors).
4. Pass only the opted-in, non-health interests from `events`. Never send calorie/macro targets, and keep "we do not sell your information" true, or add a "Do not sell or share" link and update `/privacy`.
5. Have the privacy notice reviewed by a lawyer: diet and calorie data counts as consumer health data under several US state laws.
