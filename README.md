<img width="100%" src="assets/notebook.svg" alt="Timtamz Bounty Tracker">

# Timtamz Bounty Tracker

Self-hosted bug bounty programs, tracked in one notebook. The tracker lists
visible programs with their published reward, safe harbour, KYC status,
scope, status and program score, plus curated lists (highest reward, new in
7 days, full safe harbour, paused), a Next Target pick from the score, and
anonymous Community Flags counts. The interface is available in Indonesian
and English, with light and dark notebook themes.

## Data

Program data is read at runtime on the server from the private
`timtaamz/timtamz-bounty-data` repository (`data/programs.json`,
`data/manifest.json`, `data/stats.json`, `data/changes.json`) through the
GitHub Contents API with a read-only token supplied through the
`GITHUB_DATA_TOKEN` environment variable. Responses are cached in memory for
about 15 minutes and carry `Cache-Control: public, s-maxage=900,
stale-while-revalidate`. If the token or data source is unavailable, the API
serves the empty snapshot in `public/data-fallback.json` and marks the
response `fallback: true` / `stale: true` instead of pretending to be live.

Hidden/flagged records never leave the server: public pages, the API and
MCP only expose aggregate counts and anonymous flag entries (status only, no
company, URL or reason). Private fields such as evidence quotes, internal
notes and flag reasons are stripped before serialization. There is no
per-user data in the API or MCP.

source license). This is a directory only: always check the official program
policy before acting. Listing here grants no testing permission, and unknown
KYC never means KYC is not required.

## Routes

| Route | What it returns |
| --- | --- |
| `/` | Notebook tracker UI |
| `/program/<slug>` | Shareable page per visible program |
| `/changes` | Change history page (new, reward, paused) |
| `/changes.xml` | RSS feed of changes |
| `/llms.txt` | Machine-readable summary for AI tools |
| `/api` | API documentation |
| `/api/data` | All visible programs, stats, changes, anonymous flag counts |
| `/api/program/<slug>` | One visible program as JSON |
| `/api/changes` | Changes as JSON (`days`, `type` filters) |
| `/api/mcp` | Read-only MCP server (JSON-RPC): `search_programs(query, min_reward)`, `get_program(slug)`, `list_new(days=7)`, rate limited to 60 requests per minute per IP |

API responses include the snapshot time, `stale`/`fallback` flags and the
data credit. Unknown or hidden slugs return 404.

## Program score

Published reward earns 40 points, full safe harbour 25 (partial 10),
published contact 15, active status 10, and each published reward tier 2
points up to 10. Hidden and paused programs are unranked and stay out of
Next Target. The score measures published policy information only; it does
not guarantee safety, permission or payment.

## What is still a local simulation

Sign-in (GitHub / Google / X), per-user notes, statuses, bookmarks,
watchlist, reminders, report drafts, notifications and the dashboard are a
local demo: profiles live only in the visitor's browser storage, no real
account is connected, and nothing is sent anywhere. The header and sign-in
dialog label this honestly as a local demo/simulation. `BACKEND.md` keeps
the proposal for real accounts and per-user storage; it is not installed.

## Layout of this repository

- `public/` — static notebook UI (`index.html`, UI scripts, `style.css`,
  `assets/`, favicon, empty `data-fallback.json`). `public/catalog.js`
  fetches `/api/data` and builds the rows from real records.
- `api/[...route].js` — serverless entry point for the API and public data
  routes; `vercel.json` maps `/llms.txt`, `/changes`, `/changes.xml` and
  `/program/<slug>` onto it.
- `lib/data.js` — server-side data layer: runtime fetch, normalization,
  hidden/private stripping, caching, fallback.
- `lib/handler.js` — routing, API/MCP logic, RSS, llms.txt and the
  server-rendered program/changes/API pages.
- `scripts/dev-server.mjs` — local server mirroring the same routes.
- `tests/api.test.mjs` — data-layer, route and MCP tests.
- `assets/notebook.svg` — repository hero; `public/assets/tamz.svg` is the
  Tamz character used in the tracker and as the favicon.

Fonts use system font stacks similar to Inter/Manrope/Caveat; no font files
are bundled in this repository.
