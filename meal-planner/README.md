# Meal Planner for Two

A weekly meal planner for two people with different calorie and macro targets.

- **Separate targets for each person.** Set calories, protein, carbs and fat for each of you, or pick a preset (Balanced, High protein, Low carb, High carb).
- **Shared meals, separate portions.** You both eat the same recipe, and each portion is scaled to that person's targets. Every recipe shows what goes on each plate and how much to cook in total.
- **Options for every meal.** Each slot comes pre-selected (★) and also lists the next-best fits plus every recipe for that meal. Meals you pick by hand stay put (📌) when you rebuild.
- **Budget slider ($60–$400/week).** A lower budget reuses ingredients you're already buying and favors cheaper proteins. A higher budget adds variety and gets closer to your protein targets.
- **Grocery list with real store prices.** It pulls live prices from Kroger-family stores near your ZIP or current location, sorted by aisle, with sale prices flagged. You can choose the cheapest product or the best match, and tick off what you already have. Copy or print the list.
- **TikTok → recipe.** Paste a TikTok link. The app downloads the video, reads the caption, transcribes the voiceover and reads on-screen text from sampled frames. Claude then writes a structured recipe with gram amounts and macros. Review it, adjust any amounts, and save it, and it joins your meal options.

## Quick start

```bash
cd meal-planner
npm install
pip install -U yt-dlp            # downloads TikTok videos
cp .env.example .env             # add your keys (below)
npm start                        # → http://localhost:3000
```

Requires Node 20+, Python 3, and `ffmpeg` (`brew install ffmpeg`, `sudo apt install ffmpeg`, or `winget install ffmpeg`).

### Keys

| Setting | What it turns on | How to get it |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | TikTok import | [platform.claude.com](https://platform.claude.com/) → API keys |
| `KROGER_CLIENT_ID` / `KROGER_CLIENT_SECRET` | Live store prices | Free at [developer.kroger.com](https://developer.kroger.com/): create an app with the **product.compact** scope |

Without Kroger keys the planner still works, using typical US prices built into the app. These are labelled "est." in the list.

### Better transcription (recommended)

Many TikToks have no captions, so the voiceover must be transcribed locally. Install one of:

```bash
pip install faster-whisper      # recommended; the model downloads on first use
# or: pip install openai-whisper
```

Without it, the importer still uses the caption and on-screen text. Set `WHISPER_MODEL=small` for better accuracy on noisy videos.

## How it works

```
lib/                 shared by browser and server
  ingredients.js     ~85 ingredients: USDA macros per 100 g, aisle, typical package + price
  recipes.js         ~40 built-in recipes, each written as one base serving in grams
  planner.js         planning, portion scaling, daily totals, shopping list
server/
  index.js           HTTP server + JSON API
  kroger.js          Kroger API: OAuth, store search, product prices, package math
  tiktok.js          yt-dlp → captions/Whisper → ffmpeg frames → Claude → recipe
  transcribe.py      faster-whisper helper
public/              the web app (no build step)
tests/               node --test
data/                your imported recipes (created on first save, not committed)
```

**Planning.** Each meal gets a share of each person's daily calories (breakfast 25%, lunch 30%, dinner 35%, snack 10%, re-balanced if you skip a meal). For every slot, the planner scores each recipe on three things:
- how closely its protein/carb/fat balance matches both people's targets (missing protein counts most)
- the extra money it adds to the grocery list, given what's already in the cart
- how often it has already appeared this week

It then builds the real shopping list with whole packages. If that's over budget, it plans again with more weight on cost until the list fits. If nothing fits, you get the cheapest plan that still hits your calories, and the summary shows it in red.

**Prices.** Every ingredient has a search term. With a store selected, the server asks Kroger for the top 10 products at that store. It reads each package size ("16 oz", "1/2 gal", "12 ct", or sold by the pound) and works out how many to buy. **Cheapest option** compares the total cost of the top 6 relevant results. **Best match** takes Kroger's first result. Results are cached for 6 hours.

**TikTok import.** `yt-dlp` fetches the video, caption and any subtitles. If there are no subtitles, Whisper transcribes the audio locally. `ffmpeg` grabs 10 frames across the video, because creators often show amounts on screen without saying them. Claude (`claude-opus-5-5`, structured outputs) gets the caption, transcript and frames. It returns the ingredients with grams, per-ingredient macros, a match to the app's ingredient database where one exists, and steps. It also lists anything it had to estimate. Matched ingredients use the app's own nutrition and prices. Unmatched ones (e.g. gochujang) keep Claude's estimates and are searched at the store by name.

If a link won't download (private video, photo slideshow, or TikTok blocking requests), save the video from the TikTok app and upload it. You can also paste the caption or recipe text.

## Tests

```bash
npm test
```

Covers the planner (every slot filled, calories within 10%, budget behaviour, locks, vegetarian), shopping-list package math, Kroger price selection against a mocked API, and the Claude request/response handling with a stubbed HTTP layer.

## Limits

- Live prices cover only Kroger-family stores (Kroger, Ralphs, Fred Meyer, King Soopers, Smith's, Fry's, QFC, Dillons, Harris Teeter, Mariano's, Pick 'n Save, Food 4 Less, and others). Walmart, Target and Aldi don't offer a public price API. Elsewhere the estimates are national averages.
- Nutrition is computed from reference values, so it's a planning estimate, not a lab measurement.
- Downloading TikTok videos may be against TikTok's terms of service. Use this for your own personal recipe collection.
