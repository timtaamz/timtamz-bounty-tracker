# Timtamz Bounty Tracker — login & KV migration

Status: code implemented in this branch. Production login only starts
working after the console steps below are done by the site owner and the
branch is merged/deployed once. Until then the sign-in buttons redirect
to `/api/auth/<provider>`, which answers `503 login is not configured`
when the environment variables are missing.

## What the code does

- OAuth login with GitHub, Google and X, every provider with fresh PKCE S256 and single-use server-side state (10 minutes):
  `GET /api/auth/github|google|x` → provider →
  `GET /api/auth/callback/github|google|x`.
- The session cookie (`timtamz_session`, HttpOnly, Secure, SameSite=Lax)
  is an opaque signed handle; the revocable session record lives in KV
  for 8 hours. No provider tokens are stored. `GET /api/auth/me`
  returns the user, a non-secret session binding and expiry, or `null`;
  profile requests must send that binding as `X-Timtamz-Session`, so a
  stale tab cannot write into a switched account. Starting a new login
  or `POST /api/auth/logout` (exact-origin only) revokes the old session.
- The notebook profile syncs to native Cloudflare KV (binding `TIMTAMZ_KV`; REST env is only a legacy local fallback) under one
  key per account: `timtamz:bounty:user:<provider>:<id>:profile`. The
  provider and id always come from the server session record, never
  from the client, so accounts cannot read or write each other.
- `GET /api/profile` returns `{ version, updatedAt, profile }`.
  `PUT /api/profile` takes `{ expectedVersion, profile }`. A stale writer
  gets `409 { error, version, updatedAt, profile }`; sync pauses with no
  automatic merge, and export (version 3) contains both copies.
  `DELETE /api/profile` takes `{ expectedVersion }` and writes a
  versioned tombstone. Native KV is eventually consistent with no atomic
  compare-and-set, so same-second same-account writes remain the known
  last-write-wins window; no paid Redis is required.
- Nothing personal is kept in `localStorage`. Signing out or switching
  accounts clears the previous account's local state.

## Environment variables (Vercel project `timtamz-bounty-tracker`)

Set these in Vercel → Project → Settings → Environment Variables
(Production, and Preview only if preview login is wanted). Values are
secrets: never commit them, never paste them in chat or issues.

| Name | Value |
| --- | --- |
| `TIMTAMZ_SESSION_SECRET` | Random secret, at least 32 characters (e.g. `openssl rand -hex 32`) |
| `TIMTAMZ_GITHUB_CLIENT_ID` / `TIMTAMZ_GITHUB_CLIENT_SECRET` | GitHub OAuth app credentials |
| `TIMTAMZ_GOOGLE_CLIENT_ID` / `TIMTAMZ_GOOGLE_CLIENT_SECRET` | Google OAuth web client credentials |
| `TIMTAMZ_X_CLIENT_ID` / `TIMTAMZ_X_CLIENT_SECRET` | X OAuth 2.0 client credentials |
| `TIMTAMZ_KV_REST_API_URL` / `TIMTAMZ_KV_REST_API_TOKEN` | KV REST endpoint and token |
| `TIMTAMZ_BASE_URL` | Optional. Only when the public origin differs from the request host, e.g. a custom domain: `https://timtamz-bounty-tracker.vercel.app` |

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
  site. When connecting, copy the REST URL/token values into the
  `TIMTAMZ_KV_REST_API_URL` / `TIMTAMZ_KV_REST_API_TOKEN` variables
  above (the auto-created variable names may differ; the code only
  reads the `TIMTAMZ_*` names).
- **Create a new Timtamz KV store**: Vercel → Storage → Create → KV,
  name it e.g. `timtamz-bounty-kv`, connect it to the
  `timtamz-bounty-tracker` project, then set the two `TIMTAMZ_KV_*`
  variables from its REST credentials.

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
  URL `https://timtamz-bounty-tracker.vercel.app/api/auth/callback/github`.
  GitHub allows one callback URL per OAuth app: if the legacy callback
  must stay live during transition, create a second OAuth app named
  Timtamz Bounty Tracker for the new domain instead of editing the old
  one, and use its credentials in the `TIMTAMZ_GITHUB_*` variables.
- Google (Google Cloud Console → APIs & Services → OAuth consent
  screen): app name `Timtamz Bounty Tracker`, support email and logo
  updated, authorized domain `timtamz-bounty-tracker.vercel.app` (add
  the custom domain too if one is used). Then Credentials → the web
  OAuth client: add authorized redirect URI
  `https://timtamz-bounty-tracker.vercel.app/api/auth/callback/google`
  (Google allows several redirect URIs on one client).
- X (developer portal → app → User authentication settings): app name
  `Timtamz Bounty Tracker`, callback URI
  `https://timtamz-bounty-tracker.vercel.app/api/auth/callback/x`,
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
- Sessions last 8 hours. Rotating `TIMTAMZ_SESSION_SECRET` signs
  everyone out.
- Preview deployments have different hostnames, so OAuth callbacks
  registered for production will not match previews. Test login on
  production (or register the preview callback temporarily), not by
  loosening the production configuration.
