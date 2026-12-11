# Egypt Finishing Market — Competitor Research Dashboard

A static competitor-research dashboard for the Egyptian turnkey finishing and interior fit-out market (تشطيب شقق، تشطيب فلل، تصميم وتنفيذ، fit-out).
It is built from a documented collection of **active ads in the Meta Ad Library, filtered to Egypt**.

Its structure follows the earlier *Competitor Research* dashboard: Dashboard, Competitors, Ad Gallery, Ad Insights, Compare, Research Keywords, and Data & Backup.
It is a separate site with its own storage keys, so the two never share or overwrite each other's data.

**Live site:** https://hagarrmohamed.github.io/Egypt-Finishing-Competitor-Research/

## What is in the data

The numbers in the app are always computed from the data. The dashboard and the **Research Keywords** page show the current counts:

- keywords searched, by status;
- ad cards captured, and unique ads after deduplication;
- advertisers reviewed, with how each was classified;
- competitors, and ads with screenshots.

Where each part comes from:

- **Ads:** every ad was seen on the public Ad Library page with these filters: country Egypt, all ads, active only, keyword search. Each ad keeps its Library ID, start date, page, copy, CTA and destination, plus a link to its Ad Library page.
- **Competitors:** advertisers classified by hand as *Direct*, *Indirect* or *Adjacent* from what their ads say. Advertisers judged *Not relevant* are excluded; these were mostly real-estate listings, furniture shops, training courses and unrelated products. The full list of classifications is in `data/classification.json`.
- **Profiles:** services, locations named and a positioning hypothesis, each taken from the advertiser's own ad copy using rules in `tools/profile.py`. Every field is labelled as rule-extracted and should be read as such.
- **Tags:** strategies, angles, offers and pains, assigned by the keyword rules in `js/constants.js`. The words that matched are stored with each ad as evidence. Confidence depends on how many distinct advertisers show the pattern: 1 is Low, 2–4 Medium, 5 or more High.
- **Not included:** any performance data. The Ad Library does not publish spend, reach or results for commercial ads in Egypt, so the app never ranks creatives as "winners".

## Why the Ad Library API is not used

The [Ad Library API](https://www.facebook.com/ads/library/api/) (`ads_archive`) only returns ads about social issues, elections or politics, plus ads delivered in the EU/UK.
Ordinary commercial ads that run only in Egypt are not returned. The collection was therefore done in a normal browser on the public Ad Library website, logged out.

The collector:

- uses the same pages any visitor sees;
- does not log in;
- does not solve CAPTCHAs;
- stops if a login wall or checkpoint appears;
- scrolls each search a fixed number of times, so it is a sample of what Meta shows first, not a full census.

## Running locally

No build step and no dependencies.

```bash
python -m http.server 8765
# open http://127.0.0.1:8765/
```

Data is stored in the browser (`localStorage` key `efr.research.v1`; uploaded images in IndexedDB `efr-images`).
The published dataset `data/research.json` is merged in on load:

- your own edits are kept;
- deleted research records stay deleted;
- **Data & Backup → Restore published research** resets to the published version.

### Storage limitations

- Data lives only in the current browser. Export a JSON backup regularly; the app shows when the last backup was made and warns when there are newer edits.
- Uploaded images stay in this browser and are not included in JSON exports.
- Browser storage is limited to a few MB for `localStorage`. The published research is reloaded from `data/research.json`, so it does not need to fit there twice.

## Deduplication

| Record | Key | Fallback |
|---|---|---|
| Ad | Ad Library ID (`lib:<id>`) | normalised advertiser + first 160 normalised characters of copy + start date |
| Competitor | Facebook Page id/username | normalised name |
| Keyword | normalised text | — |

When you save or import, the app blocks duplicates and counts them on the Data page.
An ad that appears under several keywords is stored once, and every matching keyword is listed on the ad.

## Research pipeline (`tools/`)

Run these with Python 3 + Playwright (Chromium/Chrome), and Deno for the tagging step.

1. **`collect.py <research_dir> [keyword…]`** — opens each keyword search URL from `keywords.json` and saves one `raw/<hash>.json` per keyword: the result count text and every rendered ad card.
   - It is resumable: keywords that already have a capture are skipped.
   - It records failures and stops on a login wall.
2. **`aggregate.py <research_dir>`** — merges the captures, deduplicates by Library ID, groups ads by advertiser Page, and writes `agg.json`.
3. **Manual review** — an analyst classifies each advertiser in `decisions.json` as D, I, A or N, plus a segment code. Nothing is classified automatically.
4. **`profile.py <research_dir>`** — writes the rule-extracted profile fields (`profiles.json`). Corrections made by hand go in `profiles_manual.json`.
5. **`shots.py <out_dir> <libraryId…>`** — screenshots each ad from its public `?id=` page into `data/ads/<id>.jpg`. It is paced politely.
6. **`build_dataset.py <research_dir> <project_dir>`** — writes `data/research.json`.
   - A keyword becomes *Reviewed* only when every advertiser it returned has a decision.
   - Capture errors are marked *Failed*.
7. **`deno run --allow-read --allow-write tools/tag.js`** — applies the app's tagging rules to rule-tagged ads.

The keyword statuses in the app are *Not started*, *Opened – pending review*, *Collected – needs review*, *Reviewed* and *Failed*. Opening a search link never marks a keyword as done.

## Tests

```bash
deno test --allow-read --location http://localhost/ tests/      # store/unit tests
python tests/e2e.py http://127.0.0.1:8765/ ./e2e-shots         # Playwright browser tests
```

## Deployment

The site is plain static files served by GitHub Pages from the `main` branch root; `.nojekyll` is included.
No API keys, tokens or secrets are used anywhere in the code or data.
