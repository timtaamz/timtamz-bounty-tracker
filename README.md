<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="./public/assets/hero/timtamz-bounty-tracker.png">
  <img src="./public/assets/hero/timtamz-bounty-tracker-lite.webp" width="100%" alt="Timtamz">
</picture>

# Timtamz Bounty Tracker

[**Open Timtamz Bounty Tracker**](https://timtamz-bounty-tracker.vercel.app) · [3. Program directory](#3-program-directory) · [4. Tools](#4-eight-notebook-tools) · [5. API and MCP](#5-public-routes-and-api) · [7. Privacy](#7-privacy-and-safety) · [9. Maintenance](#9-maintenance)

Self-hosted bug bounty programs, tracked in one notebook.

Timtamz Bounty Tracker brings published program policies, scope information, safe harbour, identity verification requirements, reward tables and program changes into a single research workspace. It is designed to help researchers read and compare program terms before making decisions, without treating a listing or a score as permission to test.

The notebook interface supports Indonesian (Bahasa Indonesia) and English, with light and dark themes. Public program browsing is separate from the personal workspace and does not require an account.

## 1. At a glance

The figures below describe the source dataset snapshot generated on **1 January 2027 at 00:24:45 UTC (07:24:45 WIB)**. They are not hard-coded live counters; the website reads the current approved data at runtime.

| Dataset metric | Count | Meaning |
| --- | ---: | --- |
| Total programs | 369 | Active and paused records in the source dataset. |
| Active | 175 | All records marked active, including hidden records. |
| Visible active | 171 | Active records available in the public directory. |
| Paused | 194 | Records marked paused in the dataset. |
| Full safe harbour | 81 | Active records with full safe harbour recorded. |
| Published reward tables | 163 | Active records with published reward tables. |
| Hidden or flagged | 6 | Four active and two paused records withheld from public listings. |
| Notebook tools | 8 | Program browsing and research utilities. |
| Interface languages | 2 | Indonesian and English. |

Visible active is a subset of active, not a separate total. Hidden records contribute only to aggregate counts and anonymous flag entries in public responses.

## 2. Start reading

1. Open [Timtamz Bounty Tracker](https://timtamz-bounty-tracker.vercel.app) and check the data snapshot date and availability.
2. Browse Programs, search for a company, or narrow the directory by status, safe harbour, KYC, reward availability, scope or score.
3. Open a program and read its recorded policy information, published contact, dates and official program URL.
4. Compare the listing against the current official policy. Confirm the allowed scope, restrictions, contact method and identity requirements independently.
5. Review [Changes](#5-public-routes-and-api) to see recorded updates. A missing event does not prove a policy has remained unchanged.

## 3. Program directory

| Collection | What it shows |
| --- | --- |
| All Programs | Browse and filter visible program records. |
| Recently Added | Find programs recorded as new, including the seven-day collection. |
| Reward Changes | Review recorded changes to published reward information when available. |
| Highest reward | Sort the relevant listed programs by published maximum reward. |
| Full safe harbour | Filter active programs with full safe harbour recorded. |
| Paused | Inspect programs marked paused rather than treating them as active opportunities. |
| Community Flags | Anonymous flag entries and aggregate counts without the identity, links or reason of hidden programs. |
| Next Target | A recommendation based on the published policy score for eligible visible active programs, not a safety verdict. |

### Reading a program

| Field | How to interpret it |
| --- | --- |
| Status | Active or Paused in the approved snapshot. The official policy may have changed since it was recorded. |
| Scope | A summary of the recorded scope, not a complete authorization list. |
| Safe harbour | Full, Partial or Unknown. Read the actual legal and policy terms before relying on this label. |
| KYC | Required, Not required or Unknown. Unknown is not evidence that identity verification is waived. |
| Rewards | Published maximum and tiers, where recorded, with the original currency. No payment is promised. |
| Contact | A published contact, where recorded. The tracker has not verified mailbox existence, ownership or delivery. |
| Official URL | A reference to the program's own policy for independent review. |
| Added / Last checked | Recorded dates that help distinguish discovery from policy review. |
| Score | An information-based ranking with an explanation of its contributing factors. |

### Program score

The score reflects the completeness of published policy information. The data layer preserves supplied scores and reasons when present and otherwise calculates them using the following weights:

| Component | Maximum points |
| --- | ---: |
| Published reward | 40 |
| Full safe harbour (partial: 10) | 25 |
| Published contact | 15 |
| Active status | 10 |
| Published reward tiers (2 points each) | 10 |
| **Total** | **100** |

Hidden and paused programs are not ranked and are excluded from Next Target. A contact contributes points for being recorded, not for being verified. A high score is neither a measure of authorization nor a guarantee of safety or payment.

## 4. Eight notebook tools

The Tools menu brings together the directory and seven research utilities.

| Tool | Purpose | Limits |
| --- | --- | --- |
| 1. Programs | Search, sort and filter the visible catalog; open program details and compare recorded policy information. | Works from an approved snapshot, not a live audit of every policy. |
| 2. Email checker | Review the format of a contact address and compare its domain with the recorded program information. | No DNS lookup, mailbox verification or delivery check. |
| 3. Lookup | Find records by company or domain in the loaded public catalog. | Does not scan a website or discover external targets. |
| 4. Markdown to Gmail | Format a report draft, preview it and copy formatted text or HTML. | No Gmail integration or automatic sending. |
| 5. Bug bounty dork search | Search loaded program records by company, scope or policy keyword, with policy filters. | Searches the public catalog only, not external search engines. |
| 6. Toolbox | Count and clean text, remove duplicate lines, format JSON and calculate date differences or estimated net payouts. | Utilities work with supplied input rather than external verification. |
| 7. Report tracker | Organize manually entered report records, response statuses and outcomes. | No synchronization with external program or reporting services. |
| 8. Report builder | Prepare a structured report, preview Markdown and export a draft. | Does not submit reports automatically. |

### Account and personal workspace status

The public catalog and server-side data routes are implemented. The repository also contains personal workspace interfaces for notes, bookmarks, watchlists, reminders, drafts, report logs and dashboard views.

**Real OAuth login and account-backed storage are implemented** (GitHub, Google and X; notebook profile synced to KV per account). They go live once the owner finishes the console configuration in [docs/AUTH-KV-MIGRATION.md](docs/AUTH-KV-MIGRATION.md); until the environment variables are set, sign-in answers "login is not configured". Background notifications are not available. Account-dependent tools should still not hold confidential records.

## 5. Public routes and API

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/` | Notebook tracker and program directory. |
| GET | `/program` | Index of visible program pages. |
| GET | `/program/<slug>` | Shareable page for a visible program. |
| GET | `/changes` | Recorded program additions, reward changes and paused events. |
| GET | `/changes.xml` | RSS feed of public change events. |
| GET | `/llms.txt` | Machine-readable overview for AI tools. |
| GET | `/api` | API documentation. |
| GET | `/api/data` | Visible catalog, aggregate statistics, changes and anonymous flags. |
| GET | `/api/program/<slug>` | JSON record for one visible program. |
| GET | `/api/changes` | JSON change history with optional `days` and `type` filters. |
| GET / POST | `/api/mcp` | Read-only MCP discovery and JSON-RPC requests. |

API responses include the snapshot timestamp, data credit and `stale` / `fallback` indicators. Hidden or unknown program slugs return 404. Change types are `new`, `reward` and `paused`. The initial dataset contains derived addition and paused events, not an invented historical reward timeline.

### Model Context Protocol (MCP)

The server implements a read-only JSON-RPC interface over HTTP POST. Its discovery endpoint describes the available tools.

| MCP tool | Parameters | Result |
| --- | --- | --- |
| `search_programs` | `query`, `min_reward` (optional) | Matching visible program records. |
| `get_program` | `slug` | One visible program record. |
| `list_new` | `days` (defaults to 7) | Visible programs added within the selected period. |

The server implements an in-memory limit of 60 MCP requests per minute per IP. The MCP tools do not modify data, submit reports, authenticate users or expose personal workspace contents. Check the snapshot indicators before using any returned information.

## 6. Data architecture

The public website repository contains the interface, data access layer and public route handlers, rather than the full private program dataset.

The server reads approved records at runtime from the private `timtaamz/timtamz-bounty-data` repository via the GitHub Contents API. Its data contract consists of:

| Source file | Purpose |
| --- | --- |
| `data/programs.json` | Structured program records. |
| `data/manifest.json` | Dataset metadata and snapshot timestamp. |
| `data/stats.json` | Aggregate statistics derived from the records. |
| `data/changes.json` | Recorded changes in the dataset. |

A repository-scoped, read-only token supplied on the server through `GITHUB_DATA_TOKEN` is used for access. The token is not part of the public client.

The server normalizes records, deduplicates slugs, strips hidden and private information, and caches the public payload for approximately 15 minutes. If a refresh fails, the last available cached payload is marked stale. If no cached payload is available, the empty fallback snapshot is returned with `fallback: true` and `stale: true`. This distinguishes unavailable information from a real directory with zero programs.

The program pages, RSS, llms.txt, API and MCP are based on the same public data layer.

## 7. Privacy and safety

- The tracker is a research directory, not a grant of permission to test or an assurance of a program's legitimacy.
- Always confirm the current official policy and its permitted scope before taking any action. Paused, unclear or out-of-scope programs should not be treated as authorized targets.
- Published contacts are not independently verified. Confirm the official reporting channel before sharing anything.
- Hidden records, private evidence, internal notes, flag reasons and private target lists are excluded from public serialization. Flags expose anonymous entries and aggregate counts, not program identities.
- Public API and MCP responses contain no personal workspace data. Private data access credentials stay on the server.
- Personal workspace data syncs to the signed-in account's KV profile, isolated per provider account. Still avoid confidential report contents, credentials, personal information or other sensitive material.
- Drafting and copying report content do not send mail or submit reports.

## 8. Repository guide

| Path | Responsibility |
| --- | --- |
| [`docs/assets/notebook.svg`](docs/assets/notebook.svg) | Animated notebook hero used at the top of this README. |
| [`public/index.html`](public/index.html) | Main notebook interface and page structure. |
| [`public/style.css`](public/style.css) | Notebook styling, responsive layout and themes. |
| [`public/catalog.js`](public/catalog.js) | Public data loading, catalog mapping and snapshot state. |
| [`public/app.js`](public/app.js) | Directory, search, filters, score explanations and account-dependent interface. |
| [`public/tools.js`](public/tools.js) | Eight-tool workspace and report-related utilities. |
| [`public/planner.js`](public/planner.js) | Watchlist, calendar, personal dashboard and privacy interfaces. |
| [`public/experience.js`](public/experience.js) | Command palette, navigation and notebook interactions. |
| [`public/preferences.js`](public/preferences.js) | Indonesian and English interface text, preferences and notifications interface. |
| [`public/reader.js`](public/reader.js) | Program, changes, RSS, API, MCP and llms.txt reader views. |
| [`public/data-fallback.json`](public/data-fallback.json) | Empty fallback snapshot used when public data is unavailable. |
| [`public/assets/`](public/assets/) | Notebook and character artwork, plus interface assets. |
| [`api/[...route].js`](api/%5B...route%5D.js) | Entry point for public server requests. |
| [`lib/data.js`](lib/data.js) | Server-side runtime reads, normalization, privacy filtering and caching. |
| [`lib/handler.js`](lib/handler.js) | Public pages, API, MCP, RSS and llms.txt responses. |
| [`tools/tests/api.test.mjs`](tools/tests/api.test.mjs) | Automated tests for the data layer, privacy, routes, MCP and fallback behavior. |
| [`docs/BACKEND.md`](docs/BACKEND.md) | Proposed account-backed storage and authorization design. |

## 9. Maintenance

The data maintenance workflow is separate from website development. Daily screening is intended to propose changes through a pull request for review, rather than automatically treating newly observed information as approved.

1. Review proposed changes against the program's current official policy and reporting channel.
2. Keep unknown fields unknown when evidence is insufficient. Do not label a contact verified solely because it is published or has a matching domain.
3. Preserve stable slugs and accurate status, scope, safe harbour, KYC, reward currency and review dates.
4. Review the private dataset's manifest, statistics and change records for consistency. Record changes only when supported by evidence.
5. Confirm that hidden records and private fields remain excluded from all public payloads, including change events.
6. Review the data pull request before accepting changes into the approved dataset.
7. When maintaining website code, verify the data layer, public routes, MCP tools, fallback behavior and both interface languages. The automated API tests are documented in [`tools/tests/api.test.mjs`](tools/tests/api.test.mjs).

## 10. More from Timtamz

| Notebook | Focus |
| --- | --- |
| [Timtamz Website](https://timtamz.vercel.app) | Personal projects and experiments. |
| [Timtamz Journal](https://timtamz-journal.vercel.app) | Notes from building and learning. |
| [Timtamz Network Guide](https://timtamz-network.vercel.app) | Blockchain networks, testnets and learning exercises. |
| [Timtamz DevTools](https://timtaamz-devtools.vercel.app/) | Browser-based developer utilities. |
| [Timtamz Mint Notes](https://timtamz-mint.vercel.app) | NFT mint research. |
| [Timtamz Onchain Detective](https://timtamz-onchain.vercel.app) | Public blockchain data exploration and practice cases. |

## 11. Artwork and credits

The animated notebook hero and Timtamz character are part of the owner's visual identity. The interface uses system font stacks; no font files are bundled in this repository.

The initial program dataset was migrated from the owner's earlier tracker snapshot into the Timtamz Bounty Tracker schema. Program facts and policy references belong to their respective sources, and the owner's dataset attribution is maintained separately with the private data.

The tracker credits Timtamz Bounty Tracker in public data responses. This project is licensed under the [Timtamz License](docs/LICENSE).
