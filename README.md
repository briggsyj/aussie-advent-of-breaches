# Aussie Advent of Breaches

A data breach advent calendar for December 2026. Twenty-four doors, one per day, each hiding the breaches in the news that day. It is a plain static site (no framework, no runtime dependencies) that is rebuilt and deployed to GitHub Pages every night.

## How it behaves

- **Past days** show as open cells. Click one to print that day's "receipt".
- **The latest published day** is a big corrugated-paper door. Grab any corner and peel it, or click or press Enter. It tears open like a page turning, then the day's breaches are revealed.
- **Doors never open early.** A door is openable only when its date has arrived (Sydney time) **and** that day's report exists in the build. Future days' data is never shipped to the browser, so there is nothing to peek at, and the app refuses to open anything else even if `localStorage` is edited.
- **Progress is remembered** in the browser's `localStorage` under `aussie-advent:<edition>`. Bump `edition` in `data/site.json` to start everyone fresh; older editions' saved progress is cleaned up on next visit.
- A door unlocks as its day ends (the nightly build, about 11pm Sydney time), once the day's leaks are in.

## Day files

One file per day, `data/breaches/YYYY-MM-DD.json` (1 to 24 December 2026):

```json
{
  "date": "2026-12-05",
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

A day with no file stays locked. Files are validated on every build (`npm run validate`), and the build refuses to ship a day that has not happened yet in Sydney. All text is shown with `textContent`, never as HTML, so scraped or AI-written text cannot inject markup.

## Nightly pipeline (`.github/workflows/site.yml`)

| trigger | what happens |
| --- | --- |
| cron `0 12 1-24 12 *` (23:00 AEDT, 1 to 24 Dec) and manual dispatch | **ingest** the day, validate, commit the day file to `main`, build, deploy, tag a release |
| push to `main` | test, build, deploy, tag a release (no ingest) |
| pull request | test and build only |

Each deploy publishes to GitHub Pages and creates a release tagged `site-YYYY-MM-DD` (`-r<run>` for later deploys the same day) with the exact built site attached as `site.zip`.

### Plugging in your news pipeline

The repo ships **no news source**. Until you add one, the nightly run logs a warning and the day's door stays locked. To add one, set a repository **variable** `INGEST_COMMAND` (Settings, Secrets and variables, Actions, Variables). It is run through the shell with:

- `INGEST_DATE`: the day to produce, `YYYY-MM-DD`
- `INGEST_OUT`: the file it must write, in the format above

Its output is validated before being accepted; a bad file fails the run and is discarded. Put any API keys in repository **secrets** and pass them via the `env:` block of the "Ingest" step (there is a commented example). Run a day by hand from the Actions tab (Run workflow) and optionally give it a date to backfill.

## One-time GitHub setup

1. Settings, Pages, **Source: GitHub Actions**.
2. If `main` is protected, allow `github-actions[bot]` to push (the nightly job commits the day file).
3. Settings, Actions, General, Workflow permissions: leave the default; the workflow requests what it needs.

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
