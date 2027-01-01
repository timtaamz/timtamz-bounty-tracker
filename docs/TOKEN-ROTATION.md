# Data token rotation

The website reads the private data repository at runtime with a
fine-grained GitHub token stored only as the Vercel environment variable
`GITHUB_DATA_TOKEN`. The token value must never appear in chat, commits,
logs, or files.

Current token: read-only, scoped to the single private data repository
(Contents read-only), expires **1 April 2027**. A scheduled reminder is
managed separately by the owner; this document is the manual procedure.

## Rotate before expiry (start at least 7 days early)

1. In GitHub, create a new fine-grained personal access token:
   resource owner is the data repository owner, repository access limited
   to the private data repository only, permission Contents read-only,
   expiration 90 days. No other repository, no write permission.
2. In the Vercel project, replace `GITHUB_DATA_TOKEN` with the new value
   for Preview and Production. Do not paste the value anywhere else.
3. Verify a preview deployment loads live data (snapshot timestamp
   present, `fallback: false`, program counts non-zero) and that hidden
   programs still do not appear.
4. Only after verification, revoke the old token in GitHub.
5. Record the new expiry date here and reset the reminder.

## If the token expires or is revoked early

The site keeps serving the labeled empty fallback (`fallback: true`,
`stale: true`) instead of pretending to be live. Follow the same steps:
create a replacement, update Vercel, verify, then clean up. Never widen
the scope to fix an outage faster.
