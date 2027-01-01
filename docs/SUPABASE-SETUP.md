# Supabase setup — not connected yet

Status: **prepared, not connected.** This repository contains the database
schema (`supabase/schema.sql`) and this checklist only. No Supabase account
or project has been created for Timtamz Bounty Tracker, no keys exist in
Vercel, and the sign-in in the shipped UI is still a labeled local
simulation. Real login and per-user sync start only after the owner
completes the steps below and the demo adapter is replaced in code.

## What the owner must provide

1. A Supabase account and one project owned by the owner (free tier is
   enough to start; free projects can pause when idle).
2. GitHub and/or Google OAuth apps for social sign-in, with the callback
   URL copied exactly from Supabase Auth settings.
3. Approval to add the project URL and anon key to Vercel environment
   variables. The service-role key, if ever needed, stays server-only and
   is never shipped to the browser or committed.

## Connection steps

1. Create the Supabase project in the owner's account.
2. In the Supabase SQL editor, run `supabase/schema.sql` once. It creates
   `user_notes`, `user_program_states`, and `user_reports`, enables Row
   Level Security, revokes anonymous access, and restricts every row to
   `auth.uid() = user_id`.
3. Enable the chosen Auth providers (GitHub, Google, email) and allowlist
   the production site URL plus a separate preview/dev URL. Request only
   basic identity scopes; use PKCE.
4. Add `SUPABASE_URL` and `SUPABASE_ANON_KEY` to the Vercel project
   (Preview and Production). Never commit real values; `.env.example`
   carries names only.
5. Replace the local-demo adapter in the UI with the Supabase client,
   clear caches on sign-out or identity change, and keep personal
   responses out of shared caches.
6. Test before opening access: anonymous denial, two distinct users,
   cross-user read/write attempts, ownership reassignment, export of own
   data, and account deletion cascading to all three tables.

## Boundaries that stay true after connecting

- Program data stays in the private data repository; user data stays in
  Supabase. The two never mix.
- The public API/MCP never exposes per-user data.
- Deleting an account deletes that user's notes, states, and reports via
  the `on delete cascade` foreign keys.
