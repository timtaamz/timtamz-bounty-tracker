# Timtamz Bounty Tracker — login & KV migration

Status: Vercel is the primary runtime at
`https://timtamz-bounty-tracker.vercel.app`. Production login only starts
working after the Vercel KV/OAuth console steps below are done by the
site owner and this branch is merged/deployed once. Until then the
sign-in buttons redirect to `/auth/<provider>`, which answers
`503 login is not configured` when the environment variables are missing.
Cloudflare Pages remains supported when its native `TIMTAMZ_KV` binding
is present, but it is no longer the default base URL.

## What the code does

- OAuth login with GitHub, Google and X, every provider with fresh PKCE S256 and single-use server-side state (10 minutes):
  `GET /auth/google|github|twitter` → provider →
  `GET /auth/github|google|twitter/callback`. On Vercel,
  `vercel.json` rewrites those public paths to the explicit
  `api/auth/[provider].js` and `api/auth/callback/[provider].js`
  functions; the handler accepts both public and function paths.
- The session cookie (`timtamz_session`, HttpOnly, Secure, SameSite=Lax)
  is an opaque signed handle; the revocable session record lives in KV
  for 30 days. No provider tokens are stored. `GET /api/auth/me`
  returns the user, a non-secret session binding and expiry, or `null`;
  profile requests must send that binding as `X-Timtamz-Session`, so a
  stale tab cannot write into a switched account. Starting a new login
  or `POST /api/auth/logout` (exact-origin only) revokes the old session.
- The notebook profile syncs to Vercel KV / Upstash Redis over REST
  (session and OAuth state records use the same store) under one
  key per account: `timtamz:bounty:user:<provider>:<id>:profile`. The
  provider and id always come from the server session record, never
  from the client, so accounts cannot read or write each other.
- `GET /api/profile` returns `{ version, updatedAt, profile }`.
  `PUT /api/profile` takes `{ expectedVersion, profile }`. A stale writer
  gets `409 { error, version, updatedAt, profile }`; sync pauses with no
  automatic merge, and export (version 3) contains both copies.
  `DELETE /api/profile` takes `{ expectedVersion }` and writes a
  versioned tombstone. REST profile writes use an atomic Lua
  compare-and-set. If deployed on Cloudflare with the native
  `TIMTAMZ_KV` binding instead, that binding takes precedence and its
  eventual-consistency/no-atomic-CAS window remains documented in
  `docs/CLOUDFLARE.md`.
- Nothing personal is kept in `localStorage`. Signing out or switching
  accounts clears the previous account's local state.

## Environment variables (Vercel project `timtamz-bounty-tracker`)

Set these in Vercel → Project → Settings → Environment Variables
(Production, and Preview only if preview login is wanted). Values are
secrets: never commit them, never paste them in chat or issues.

| Name | Value |
| --- | --- |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | GitHub OAuth app credentials |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google OAuth web client credentials |
| `TWITTER_CLIENT_ID` / `TWITTER_CLIENT_SECRET` | X OAuth 2.0 client credentials |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | Vercel KV REST endpoint and token (preferred integration names) |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Upstash Redis REST endpoint and token (accepted instead of the pair above) |
| `TIMTAMZ_KV_REST_API_URL` / `TIMTAMZ_KV_REST_API_TOKEN` | Legacy/manual alias, only when neither integration pair is present |
| `TIMTAMZ_BASE_URL` | Optional. Defaults to `https://timtamz-bounty-tracker.vercel.app`; set only for a different public origin |

After changing environment variables, redeploy once so functions pick
them up. Batch all changes first; do not deploy per variable.

## Console steps (owner only)

### 1. KV store

Pick one:

- **Reuse the legacy KV store** (keeps existing profile data): in the
  Vercel dashboard, open the team storage list, select the legacy KV
  store, and connect it to the `timtamz-bounty-tracker` project. Rename
  the store to a Timtamz name if the dashboard allows renaming; if not,
  the old store name stays internal only — it is never shown on the
  site. The code reads the integration's `KV_REST_API_*` pair first,
  then `UPSTASH_REDIS_REST_*`; `TIMTAMZ_KV_REST_API_*` is only a
  legacy/manual alias. Never mix a URL from one pair with a token from
  another.
- **Create a new Timtamz KV store**: Vercel → Storage → Create → KV,
  name it e.g. `timtamz-bounty-kv`, and connect it to the
  `timtamz-bounty-tracker` project so Vercel injects `KV_REST_API_*`
  (or the Upstash integration injects `UPSTASH_REDIS_REST_*`).

Copying legacy data (only if a new store was created):

1. Export/scan the legacy store first and record the key count. Legacy
   profile keys may use a different prefix than
   `timtamz:bounty:user:<provider>:<id>:profile`; map each legacy key to
   the new key for the same provider + account id, and wrap the value
   as `{ "version": 1, "updatedAt": "<ISO time>", "profile": <legacy profile> }`
   if it is not already in that shape.
2. Write the copies into the new store. **Do not delete or modify the
   legacy store** during the copy.
3. Verify: key count matches, spot-check a few profiles with `GET`,
   then sign in with a known account and confirm its notebook loads.
4. Keep the legacy store untouched as the backup until the new login
   has run in production and the owner explicitly approves cleanup.

### 2. OAuth apps — rename and add the new callback domain

For each provider, rename the app to **Timtamz Bounty Tracker** and add
the new callback URL (keep the legacy callback during transition; remove
it only after the new login is verified and the owner approves):

- GitHub (Settings → Developer settings → OAuth Apps): application name
  `Timtamz Bounty Tracker`, homepage
  `https://timtamz-bounty-tracker.vercel.app`, authorization callback
  URL `https://timtamz-bounty-tracker.vercel.app/auth/github/callback`.
  GitHub allows one callback URL per OAuth app: if the legacy callback
  must stay live during transition, create a second OAuth app named
  Timtamz Bounty Tracker for the new domain instead of editing the old
  one, and use its credentials in the `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` variables.
- Google (Google Cloud Console → APIs & Services → OAuth consent
  screen): app name `Timtamz Bounty Tracker`, support email and logo
  updated, authorized domain `timtamz-bounty-tracker.vercel.app` (add
  the custom domain too if one is used). Then Credentials → the web
  OAuth client: add authorized redirect URI
  `https://timtamz-bounty-tracker.vercel.app/auth/google/callback`
  (Google allows several redirect URIs on one client).
- X (developer portal → app → User authentication settings): app name
  `Timtamz Bounty Tracker`, callback URI
  `https://timtamz-bounty-tracker.vercel.app/auth/twitter/callback`,
  website URL `https://timtamz-bounty-tracker.vercel.app`, type of app
  "Web App, Automated App or Bot" (confidential client), permissions
  read-only. X allows several callback URIs.

No legacy brand name should remain in the app names, consent screen,
homepage or website fields shown to users.

### 3. Verify before announcing

1. Merge/deploy once (owner approval), then sign in with GitHub,
   Google and X, one at a time. Each must land back on `/` signed in
   with the real account name/avatar — no placeholder names.
2. Isolation check with two different accounts (ideally different
   providers): save a note as account A, sign out, sign in as account
   B — B must see an empty notebook and must not see A's note. Sign
   back in as A — the note must still be there. In KV, confirm two
   separate keys `timtamz:bounty:user:<provider>:<id>:profile`.
3. Logout / account switch: sign out (account menu → Sign Out), reload
   — still signed out, `GET /api/auth/me` returns `{"user":null}` and
   `GET /api/profile` returns `401`. Sign in with the other account and
   confirm no leftover local state from the previous account.
4. Conflict/backup check: open the site in two browsers signed in as
   the same account, edit a note in both, save in the first, then save
   in the second. The second save must merge (newest entry wins) and
   succeed on retry — no data loss, no stuck "Conflict" state. Before
   this test, export a backup (account menu → Export My Data) and keep
   it until the test passes.
5. Test-data cleanup: delete only profiles/keys you can positively
   identify as test data (known test account provider + id, checked in
   KV first). Never bulk-delete `timtamz:bounty:user:*` and never touch
   the legacy store as part of cleanup.
6. Only after all of the above: remove legacy callback URLs from the
   OAuth apps and decide on the legacy KV store's fate, as separate
   owner-approved steps.

## Notes

- Profile size limit is 512 KB per account; oversized writes get `413`.
  everyone out.
- Preview deployments have different hostnames, so OAuth callbacks
  registered for production will not match previews. Test login on
  production (or register the preview callback temporarily), not by
  loosening the production configuration.
