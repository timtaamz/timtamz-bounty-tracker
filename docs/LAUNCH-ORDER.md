# Launch order — Explore and itskeiko last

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
4. Connect the real login backend (see `docs/SUPABASE-SETUP.md`) or
   explicitly accept launching with the labeled local demo.
5. Only then replace the itskeiko card/detail in Explore with Bounty
   Tracker: visit link to the production domain, source link to the
   public website repository.
6. Only after Explore points at the verified production site, shut down
   the itskeiko website. Keep its repository/data until the owner says
   otherwise; migration attribution stays in the private data repository.

Do not reorder steps 5 and 6, and do not shut down itskeiko while
screening or production verification is still unproven.
