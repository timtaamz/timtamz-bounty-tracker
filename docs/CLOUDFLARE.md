# Timtamz Bounty Tracker on Cloudflare

The tools move to Cloudflare; the main Timtamz website stays on Vercel.
This site runs as a Cloudflare Pages project: static files from
`public/`, dynamic routes in `functions/[[path]].js` (Pages Function,
`nodejs_compat`), per-account profiles in native Cloudflare KV
(binding `TIMTAMZ_KV`), program data read at runtime from the private
data repository. Branding is Timtamz only, with the Timtamz character
logo (`timtamz-logo-512.png` for OAuth consoles, `timtamz-logo-192.png`
for small icons, `timtamz-logo-1080.png` master).

Dynamic routes: `/api/*` (data, program, changes, MCP, auth, profile),
`/llms.txt`, `/changes`, `/changes.xml`, `/program/<slug>`.
OAuth callbacks: `/api/auth/callback/github`, `/api/auth/callback/google`,
`/api/auth/callback/x`. Session cookie `timtamz_session` (HttpOnly, Secure, SameSite=Lax) is an
opaque handle to an 8-hour revocable KV session; every provider uses
PKCE S256 with single-use state; provider tokens are never stored.

## Console steps (owner, once)

1. Cloudflare dashboard → Workers & Pages → Create → Pages → Connect to
   Git → repository `timtaamz/timtamz-bounty-tracker`, production branch
   `main`. Build command: none. Build output directory: `public`.
   Project name `timtamz-bounty-tracker` gives
   `https://timtamz-bounty-tracker.pages.dev`.
2. Workers & Pages → KV → Create namespace `timtamz-bounty-kv`. Copy its
   namespace id into `wrangler.toml` (`id` and `preview_id`); the id is
   not a secret. Commit that one change on the same branch before merge.
3. Pages project → Settings → Environment variables (Production and
   Preview), values set by the owner only, never committed:
   `GITHUB_DATA_TOKEN` (read-only, private data repo only),
   `TIMTAMZ_SESSION_SECRET` (random 32+ bytes),
   `TIMTAMZ_GITHUB_CLIENT_ID`, `TIMTAMZ_GITHUB_CLIENT_SECRET`,
   `TIMTAMZ_GOOGLE_CLIENT_ID`, `TIMTAMZ_GOOGLE_CLIENT_SECRET`,
   `TIMTAMZ_X_CLIENT_ID`, `TIMTAMZ_X_CLIENT_SECRET`.
   `TIMTAMZ_BASE_URL` already comes from `wrangler.toml`; change it there
   if a custom domain is attached later.
4. OAuth apps, all named **Timtamz Bounty Tracker** with the Timtamz
   character logo:
   - GitHub OAuth App: homepage `https://timtamz-bounty-tracker.pages.dev`,
     callback `https://timtamz-bounty-tracker.pages.dev/api/auth/callback/github`.
   - Google Cloud OAuth client (Web): consent screen app name
     "Timtamz Bounty Tracker", logo `timtamz-logo-512.png`, authorized
     redirect URI `https://timtamz-bounty-tracker.pages.dev/api/auth/callback/google`.
   - X developer app: callback
     `https://timtamz-bounty-tracker.pages.dev/api/auth/callback/x`,
     website `https://timtamz-bounty-tracker.pages.dev`.
5. Preview deployment first: check `/`, `/llms.txt`, `/api/data`,
   `/api/mcp`, `/changes.xml`, one `/program/<slug>`, sign in with each
   provider, save a note, sign out, sign in with a second account and
   confirm isolation, then merge and let production deploy once.
6. Only after the Cloudflare site is verified: point Explore to the new
   address, keep the old deployment as fallback during the switch, then
   retire it. Data updates never redeploy; the site reads the private
   data repository at runtime with a 15-minute cache and stale fallback.

## Local checks

- `npm test` — handler, auth/KV, and Cloudflare adapter tests.
- `npx wrangler pages dev public` — local Pages + Functions + KV
  (needs the owner's Cloudflare login for remote resources; local KV is
  simulated). Secrets for local dev go in `.dev.vars` (git-ignored).

## Notes

- Cloudflare KV is eventually consistent and has no atomic
  compare-and-set; profile writes check the version before writing and
  return 409 with the server copy on conflict, same as before. Two
  simultaneous writes from the same account in the same second are the
  only window where last-write-wins can occur.
- MCP rate limiting is in-memory per isolate (60/minute per IP), same
  behaviour as the previous runtime.
- Hidden/flagged programs are stripped server-side before any response;
  public routes never expose per-account data.
