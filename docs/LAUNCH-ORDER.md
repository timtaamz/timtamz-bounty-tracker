# Launch order — Explore and the legacy site last

Nothing in this document has been executed yet. It records the safe order
so the old tracker is never switched off before the new one is proven.

1. Merge the routing/preflight PR and deploy production once, after the
   owner approves the preview.
2. Verify production: live data counts, `/program/<slug>`,
   `/api/program/<slug>`, `/llms.txt`, `/api/mcp`, `/changes`,
   `/changes.xml`, ID/EN, dark mode, mobile layout, hidden programs not
   leaking.
3. Merge the data-repository screening PR so the daily screening workflow
   becomes active on the default branch, then confirm at least one
   screening run opens a review PR (or reports no changes) without
   touching production.
4. Finish the login/KV console configuration (see
   `docs/AUTH-KV-MIGRATION.md`) and verify sign-in, account isolation
   and logout in production.
5. Only then replace the legacy card/detail in Explore with Bounty
   Tracker: visit link to the production domain, source link to the
   public website repository.
6. Only after Explore points at the verified production site, shut down
   the legacy website. Keep its repository/data until the owner says
   otherwise; migration attribution stays in the private data repository.

Do not reorder steps 5 and 6, and do not shut down the legacy site while
screening or production verification is still unproven.
