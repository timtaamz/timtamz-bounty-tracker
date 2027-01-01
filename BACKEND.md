# Production proposal · design only

> Status: the public data layer described below is implemented in this
> repository (`lib/data.js`, `lib/handler.js`): runtime read from the
> private data repository, hidden/private stripping, caching, read-only
> API/MCP. Real accounts, Supabase storage and per-user sync remain a
> proposal only; the shipped sign-in is a labeled local simulation.
> Prepared artifacts: `supabase/schema.sql` (RLS schema for `user_notes`,
> `user_program_states`, `user_reports`), `docs/SUPABASE-SETUP.md`
> (owner connection checklist), `docs/TOKEN-ROTATION.md`, and
> `docs/LAUNCH-ORDER.md`. None of these connect a live backend.

## Boundaries

- Serve the static UI on Vercel. Keep anonymous browsing independent of the authentication service.
- A Vercel server function resolves the approved private GitHub data revision with a repository-scoped read-only Contents token. Validate before caching. Strip hidden rows and private fields before serialization. Return public counts and approved data only. Community reports should be anonymized. Never include personalized values in a shared CDN response.
- Persist user changes in Supabase Postgres with Auth. Standard reads and writes can use the Supabase client under the signed-in user's JWT and row-level policies. Keep personal responses out of shared caches. No Git writes or website releases for user activity. Clear memory and query caches on sign-out or identity change.
- Use stable program IDs from the private data contract. Track aliases if policy URLs change. Preserve old user records when a program is withdrawn without exposing its hidden details.

## Tables and authorization

Use auth.users.id as the owner UUID with cascading deletes. Use UTC timestamps and index user_id plus updated_at.

| Table | Key | Contents |
| --- | --- | --- |
| entries | user_id, program_id | saved, status, plain text note, note_updated_at, revision |
| preferences | user_id | allowlisted filters and sort |
| status_history | user_id, event_id | program_id, previous status, new status, changed_at |

Enable RLS before granting access. No anonymous table grants. For authenticated users enforce auth.uid() = user_id on reads, updates and deletes with USING and on inserts and updates with WITH CHECK. Reject ownership reassignment. Restrict status to the six allowed values, limit note size and validate preference keys. Write history transactionally on actual status changes through a database trigger with a fixed search path and minimal privileges. Give clients read-only history access. Use revision checks to prevent concurrent edits overwriting notes.

The owner is one server-configured immutable Auth UUID. Verify the current session server-side and compare with that UUID on each admin request. Require MFA for admin actions. Restrict administration to program publishing, moderation and aggregate health. No general user-note browser or client-editable role. Service credentials stay server-only. Never trust a supplied owner ID.

## Rollout after approval

1. Create one Supabase project. Register GitHub OAuth and Google web clients. Set the provider callback to the exact URL shown in Supabase. Store provider secrets in Auth settings. Allowlist the production site callback and separate development URLs. Request only basic identity scopes. Use PKCE and the supported SDK. Use the verified Auth UUID across providers, not provider names.
2. Create tables, constraints, policies and trigger. Test anonymous denial and two distinct users, including cross-user writes, exports, owner changes and direct history insertion. Configure the owner UUID only after verifying the owner's account.
3. Replace the demo adapter. Never ship the local profile switcher as live authentication. Keep production personal data out of local storage. Configure server-only GitHub credentials and separate administrative credentials. Apply rate limits, origin checks for mutations and no-store to all private responses. Do not log notes or tokens.
4. Offer owner-scoped JSON export and reauthenticated deletion. Use the verified session ID for both. For a data reset remove all three sets of user rows atomically. For account removal use a server-only Auth admin operation with cascading deletion, revoke sessions and clear client state. Document backup retention before accepting real users.
5. Validate provider redirects, identity linking, cross-device persistence, concurrent writes, expiration, deletion, moderation, stale program snapshots and quota alerts before opening access.

## Budget references

For eligible personal use start with Vercel Hobby and Supabase Free. Free projects can pause. Monitor database size and egress before launch. Plan for paid tiers if availability, eligibility or volume requires them.

[Supabase pricing](https://supabase.com/pricing) · [Vercel pricing](https://vercel.com/pricing) · [GitHub](https://supabase.com/docs/guides/auth/social-sign-in/auth-github) · [Google](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) · [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) · [Account deletion](https://supabase.com/docs/reference/javascript/auth-admin-deleteuser)

## Future workspace extension

No service is currently connected. Apply the same per-user RLS and ownership checks to program drafts, mail drafts, saved policy filters, workbench text and report logs. Use distinct report UUIDs, UTC audit times, a date-only submission field and fixed-point monetary amounts with currency. Include these records in self-export and deletion. Do not collect clipboard content, log draft bodies, or send mail automatically. Never ingest preview profiles into production without explicit review.

## Preferences and inbox

Store the chosen locale (id or en) and color mode in owner-scoped preferences. Store notification receipts and private report events with the same owner isolation. Deduplicate program events using snapshot revision and event ID. Never disclose hidden programs or other users’ reports. Include preferences and receipts in export and deletion.

X (Twitter) is a third local simulation only. Provider registration, production credentials and live OAuth testing remain pending for all providers.

## Planner rollout

Use separate owner-scoped watch subscriptions, reminders and display preferences. Validate all report amounts and payment dates. Derive earnings from paid report IDs, never cumulative edits. Record program revisions as append-only events from approved snapshots. Keep change history, contact verification timestamps and snapshot generation times distinct. Notify only opted-in owners, deduplicate by event ID and exclude hidden programs. Store reminder timezone and consent before adding background delivery. Cover all of these records with export, erasure and cross-account tests.

## Future public routes

Publish only verified public program fields from one versioned snapshot. Generate llms.txt, RSS and catalog responses together on refresh. Keep hidden records and personal data outside the public service. Validate input, enforce rate limits server-side across instances and use separate read-only credentials. Serve canonical program HTML only after replacing fictional examples and reviewing publication rights. Local hash navigation and simulated requests do not provision production routes.
