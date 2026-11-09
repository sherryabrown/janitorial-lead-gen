# SAM solicitation duplicates — local build verification

November 6, 2026. Local implementation and release preparation only. No commit/push, deployment, production migration, source collection, workflow resume or production repair was performed. The deployed scheduling/read split and Render Free settings remain unchanged. The unrelated `supabase/.temp/cli-latest` modification is preserved.

## Implemented behavior

SAM notices retain their provider/capture identities, but confirmed observations of the same solicitation reuse one sales lead, including Closed / Not interested. Matching uses saved official solicitation number plus full issuing-office code. Type, title, NAICS, deadline and available performance facts are consistency guards, not substitutes for identity. Changed facts/cycles, missing/placeholder keys and multiple live roots require review. Forecasts, awards and different office/solicitation identifiers remain separate. Exact legacy notice-ID matches can enrich an existing lead lacking old notice evidence; they cannot justify merging different notice IDs without proof.

The authoritative reviewed-batch planner validates intake evidence against the captured provider record, orders same-batch notices deterministically and stores compact notice-ID metadata. A verified older observation can add provenance without replacing newer source evidence. Existing sales/public business fields remain protected. New source/identity metadata uses existing import outcome definitions; provenance links alone retain unchanged outcomes. Ignored intakes, manual authorization, import uncertainty and native preparation safeguards remain.

SAM manifests bind the complete bounded source identity baseline under the existing serialized import locks, preventing two different notice IDs from inserting two leads. SAM pre-send validation also rechecks the identity scope for manual packages. Previously prepared packages are rebuilt/validated against the current planner before send; obsolete packages fail validation rather than bypassing the new rules. Existing automatic jobs retain their one bounded reprepare and uncertainty-reconciliation behavior.

The targeted repair retains all three rows and their FK/history children. It keeps the chosen closed survivor's ID, external ID, exact sales reason, notes and other protected fields, records the contributing notices, and writes two typed `sam-solicitation-v1` redirects. User sales work, conflicting ownership or an additional matching root outside the reviewed cohort stops preparation. Execution checks source registration, the bounded same-source identity set, full row baselines and scoped relationship/history baselines. Forward repair and guarded inverse repair are atomic and replay-safe; an inverse requires fresh verified after-state and rejects intervening source/user work.

Explicit county/SAM policy recognition is shared in a small dependency-free helper. County exports remain compatible. Additive migration `20261106000100_sam_solicitation_canonical_reads.sql` updates queue exclusion, canonical identity resolution, saved-report members and existing note/stage RPCs. Original actor checks/RLS and duplicate-input validation remain. Distinct stale aliases resolving to one lead are handled as one canonical mutation. Invalid/cross-source/chained/cyclic redirects fail closed. Existing county behavior is covered by regressions.

Old links retain the existing detail layout with a SAM-specific reconciliation sentence. Reports deduplicate current canonical identities using frozen outcomes/classifications and existing precedence/category unions, reject stale anchors and still show the closed survivor in all-stage report drilldowns. Original receipts and persisted run membership are not rewritten or backfilled. Saved reads remain Supabase-only.

## Private DeQueen preparation

A read-only, repeatable-read production inventory refreshed the three exact SAM rows, their same-source lead context and scoped contacts, lead/intake/request links, notes/edits, stage changes and source history. Other similarly titled forecasts/awards were excluded. No conflicting sales work was found on the two New aliases. The chosen survivor remains Not interested, and all three notices share the qualified office/solicitation and stable facts.

Ignored evidence is under `outputs/deployment/sam-solicitation-build/`. `baseline.json` and `cohort.json` are private. The final review package contains the manifest, baseline, forward SQL, ledger-recorded migration SQL and checksums. It proposes two retirements and three contributing notice IDs and explicitly records `production_sent=false` / `sent=false`. It does not apply either SQL file. Preserve the exact reviewed package and refresh/requalify it before a later production repair.

The operation is proven against sanitized fixtures in real PostgreSQL/PostgREST and PGlite. The exact private production package has not been applied or independently rehearsed against a full private-data clone; its receipt deliberately retains `native_rehearsal_required=true`. That exact-package rehearsal and refreshed production baseline are release gates, not claims supplied by fixture tests.

## Verification

Private logs/screenshots are in `outputs/deployment/sam-solicitation-build/`:

- Application suite: **216 tests passed** (`app.log`).
- Complete offline workflow suite: **425 tests passed** (`workflow-final.log`). The first run exposed a data-URL test harness that could not resolve the new shared runtime import; its compiler now bundles dependencies. The final suite passed.
- Final focused SQL/identity/repair/county/report tests passed (`qualification-final.log`, `repair-final.log`, `sam-final.log`), including capture tampering, equal-date conflicts, no false matches, deterministic batches, all sales stages, older evidence, stale imports, atomic interruption, replay, guarded rollback/replay and protected dependency conflicts.
- Full PostgreSQL 15/PostgREST suite passed on the final guarded repair/import implementation (`native-qualified.log`). New native checks prove the three-row repair, rollback/replay, protected closed data, canonical notes, frozen report classifications/outcome precedence, member/count equality, stale token rejection and actual concurrent imports on separate connections. A fixture initially truncated PostgreSQL timestamp precision through JavaScript Dates; snapshots now use `to_jsonb` to preserve microseconds instead of weakening baseline guards.
- SQL import gates passed (`sql.log`); lint, TypeScript and production build passed (`lint-final.log`, `build-final.log`). Existing Vite large-chunk advisories remain.
- Real disposable-database browser acceptance passed for User/Admin: three saved notice identities produce one closed report lead, preserving its reason/notes, with **zero Render/external requests** (`sam-browser.json`, `sam-report-*.png`). Screenshots were inspected.
- Existing User/Admin saved Schedules, Sources, history, statistics and Contracts browser acceptance passed with Render blocked (`saved-browser.log`, 43 saved RPC requests, zero execution requests).
- SAM and county old-link browser acceptance passed on built assets at desktop, 390px, 320px and 200% zoom with keyboard checks (`sam-redirect-browser.log`, `county-redirect-browser.log`). An initial development-server navigation timed out; qualification used the current built assets. No CSS redesign or unrelated responsive changes were made.

Automated coverage includes the requested duplicate/status/history, concurrency, recovery, permissions, queues, old links and reporting behaviors. Remaining human checks are the owner's review of the exact DeQueen dry-run cohort and protected sales data, then real-role preview/production acceptance under a separate authorized release. The code build does not imply that the current production duplicates have disappeared.

## Plan refinements and next step

No new table, product screen, scheduler, hosting option or broad duplicate sweep was introduced. The shared repair SQL generator reuses the county mechanism with an explicit SAM type and guarded rollback; county verification is reused for unchanged protected-data invariants. The optional `--sam-duplicates` local preview fixture is test-only. The shared runtime module required bundling in the existing mapping test harness. These support the planned identity correction rather than adding functionality.

The local implementation/qualification and release preparation complete the plan; moving it to `specs/done/` does not authorize production work. Follow [the separate release/repair runbook](2026-11-06-sam-solicitation-duplicates-runbook.md) only after a new release/repair request. Suggested commit: `fix: deduplicate SAM solicitation notices`.
