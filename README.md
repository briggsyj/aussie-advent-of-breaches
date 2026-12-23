# Aussie Advent of Breaches

**Live site: https://briggsyj.github.io/aussie-advent-of-breaches/**

A data breach calendar that started as a December 2026 advent calendar and keeps going. A new door every day, each hiding the breaches in the news that day. It is a plain static site (no framework, no runtime dependencies) that is rebuilt and deployed to GitHub Pages on every update.

## How it behaves

- **Past days** show as open cells. Click one to print that day's "receipt". The calendar shows one month at a time; arrows page back to earlier months.
- **Today** is a big corrugated-paper door. Grab any corner and peel it, or click or press Enter. It tears open like a page turning, with jingle bells, snow, baubles and mistletoe (there is a mute button, and reduced-motion settings skip the particles).
- **Doors never open early.** A door is openable only from its date (Sydney time). Future days' data is never shipped to the browser, so there is nothing to peek at, and the app refuses to open anything else even if `localStorage` is edited.
- **Progress is remembered** in the browser's `localStorage` under `aussie-advent:<edition>`. Bump `edition` in `data/site.json` to start everyone fresh; older editions' saved progress is cleaned up on next visit.
- Today's door fills up as breaches are added, and shows "As of HH:mm" for the last change.

## Booster packs (`/packs/`)

The same day files as a trading card opener ("Big hacks, rip packs"). Each breach is a card; severity 1-2 is common, 3 uncommon, 4 rare, 5 mythic. There is no button: swipe along the dotted line for a clean rip, or slash across the 3D pack any way you like for a messy one (keyboard: Enter), then flip through from least to most rare. Breaches added after you have ripped a day turn up as another pack, including on a page left open (it re-reads `data.json`). Which cards you have pulled is kept in `localStorage` under `aussie-advent-packs:<edition>`, separately from the calendar. Flick a card to go forward or back; drag slowly to spin it any way, back included. Rare and mythic have rainbow foil with a parallax window, and mythic foil is mixed with the colours in the company's picture. Touch screens get lighter effects. The day picker underneath is a monthly calendar of little packs.

Card pictures are listed in `data/card-art.json` (files in `data/art/`), one per organisation, each with its source and credit: freely licensed photos and logos from Wikimedia Commons, otherwise a logo, site icon or brand photo from the organisation's own website, used only to identify it (these belong to their owners and are not freely licensed). No people. An organisation without an entry gets a drawn emblem; delete an entry to remove a picture.

## Day files

One file per day, `data/breaches/YYYY-MM-DD.json` (1 December 2026 onwards, no end date):

```json
{
  "date": "2026-12-05",
  "updated": "2026-12-05T06:30:00Z",
  "breaches": [
    {
      "org": "Example Corp",
      "records": 120000,
      "data": "Emails and hashed passwords",
      "via": "credential stuffing",
      "spice": 3,
      "source": "https://example.com/news/story"
    }
  ]
}
```

| field | rules |
| --- | --- |
| `org`, `data`, `via` | non-empty text (max 120 / 160 / 120 chars) |
| `records` | whole number, or `null` if unknown |
| `spice` | severity 1 to 5 |
| `source` | optional, `https://` URL of the news report |
| `breaches` | at most 20; `[]` is a valid "quiet day" and still unlocks the door |

A past day with no file shows "No report filed". `updated` is optional. Files may also carry an optional `meta` object (provenance); it is ignored by the site. Files are validated on every build (`npm run validate`), and the build refuses to ship a day that has not happened yet in Sydney. All text is shown with `textContent`, never as HTML, so scraped or AI-written text cannot inject markup.

## Daily update

A scheduled Claude job searches for new breaches, adds them with `npm run add` and pushes to `main`. Its prompt is in [docs/DAILY_UPDATE.md](docs/DAILY_UPDATE.md). The push runs `.github/workflows/site.yml`, which tests, validates, builds, deploys to Pages and tags a release with `site.zip`.

Optional fallback: running the workflow by hand with a date can research that day through the Claude API (needs an `ANTHROPIC_API_KEY` secret) or your own `INGEST_COMMAND`. With neither set it does nothing.

## One-time GitHub setup

1. Settings, Pages, Source: **GitHub Actions**.
2. Repo home page, About (gear icon), Website: tick **Use your GitHub Pages website**.

## Local development

Needs Node 20 or later. No `npm install` required.

```bash
npm run dev        # builds fictional sample data (badged "Sample data") and serves http://localhost:8080
npm test           # unit tests + build checks
npm run build      # real build into dist/ from data/breaches
```

On `localhost` only, `?today=12` pretends it is 12 December and `?reset` clears saved progress, e.g. `http://localhost:8080/?today=12&reset`. These are ignored on the deployed site.

`data/sample/` holds fictional entries for development. They are never included in a normal build.

## Layout

```
data/site.json        title, edition (progress key), year, timezone
data/breaches/        one JSON file per day (the real data)
data/sample/          fictional dev data
scripts/              build, ingest hook, validate, local server
src/                  index.html, styles.css, app.js, logic.js (unlock rules, shared with tests)
test/                 node:test suites
```

## Data credit

Many entries for 2 to 20 December 2026 draw on the [Breach Help Australia](https://breachhelp.au/) breach dataset (CC BY 4.0), summarised and shortened.
