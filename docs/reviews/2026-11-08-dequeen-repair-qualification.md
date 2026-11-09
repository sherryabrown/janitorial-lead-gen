# DeQueen repair — approval package

November 8, 2026. **Qualified locally; awaiting approval. Production is unchanged.** No commit, push, deployment, production migration, repair, backfill, collection, workflow continuation or hosting change was performed. Render Free and the existing backend-waking fix are preserved.

## Exact scope for approval

Reconcile the three previously reviewed SAM notices for **Janitorial Services, DeQueen Project Office**, solicitation **W9127S27QA004**, issuing office **021.2100.USACE.SWD.SWL.W9127S**. The refreshed evidence confirms the same solicitation, notice type, NAICS, performance location and response deadline. The Oct 7 original remains the survivor; the Oct 23 and Nov 4 notices become aliases. Similarly titled forecasts and older awards are excluded. No additional matching root or conflicting sales work was found.

| Item | Before | Proposed result |
| --- | --- | --- |
| Normal Open queue, exact cohort | 2 New leads | 0 |
| Closed queue, exact cohort | 1 Not interested lead | Same 1 lead |
| Stored lead rows | 3 | All 3 retained; 2 typed aliases |
| Official notice evidence | 3 observations | All 3 retained |
| Saved-run membership | 15 rows across 15 runs | Original rows unchanged |
| Unique identities across those runs | 2 | 1 canonical identity |

The survivor keeps its ID, external ID, exact status/reason, notes, ownership, follow-up, estimates and all other protected fields. Relationships and historical records stay attached to their original stored rows. Existing duplicate links resolve to the survivor. Reports resolve identities at read time using recorded outcomes/categories/historical classifications; they do not rewrite receipts or invent missing history. Per-run member counts in this snapshot remain one; the cross-run unique count correctly falls from two to one.

The data repair changes only the three lead payloads and the source audit/version records produced by existing triggers: three additional events and three additional versions. Six other SAM lead rows in the source baseline remain unchanged. Future confirmed repeats use the existing canonical lead through the prepared importer fix.

## Exact artifacts

Private package root: `C:\Users\sherr\janitorial-lead-gen\outputs\deployment\sam-solicitation-qualification-2026-11-08\`.

- `reviewed-package\`: immutable refreshed baseline, exact UUID manifest, forward `repair.sql`, ledger-recorded `release-migration.sql`, preparation receipt.
- `qualification.json`: successful exact-package rehearsal, checks, source bindings and test results. This separate receipt satisfies the immutable preparation receipt's `native_rehearsal_required` gate **only for its matching hashes**.
- `snapshot.json`: scoped read-only production rows and schema metadata; actor references contain IDs only. These private exports are sensitive and remain ignored by Git.
- `after.json`, `reports-before.json`, `reports-after.json`: local verification evidence.
- `inverse-manifest.json`, `inverse.sql`: rehearsed guarded inverse; retain for review, never apply without fresh compatible after-state and separate authorization.
- `source-bindings.json`, `rehearse.mjs`, `focused-tests.log`: exact modified implementation/test bindings, local operator procedure and focused test output.

| Artifact | SHA-256 |
| --- | --- |
| Baseline | `fb5375483f117e671357d944741fb16a31d3be74443a0697ffa3b2f4af8ac630` |
| Manifest | `ed25be7adb8bd373641014dc072db4edc1d5ddf651e0a59b73862cfcbaec4490` |
| Forward SQL | `8ee627cbf74d90bf41dcc431aeb54c34bcdae20bc818010fc06236d9ee33c867` |
| Release migration SQL | `33d576bd245a899e6aa614531a0970043ce368fb73199aea720988323fb5c5e9` |
| Rehearsed inverse SQL | `760f22da552e4023f65df3dda7c93522f31ae8226f1c5627edab0589eeb831a9` |

## Qualification performed

The production refresh used a repeatable-read, explicitly read-only transaction at **2026-11-08 00:54:45 Eastern**. Migration `20261106000100` was absent. No production write mode was used.

A new disposable PostgreSQL 15 cluster bound only to `127.0.0.1` received the scoped private snapshot: 19 table definitions, complete required FK-parent closure, all 29 foreign keys, checks/unique constraints, generated columns, exact captured functions and enabled triggers. JSON snapshots preserved timestamp microseconds. Data was loaded before installing triggers and foreign keys; every original constraint was installed and validated before any repair test. Full cloned row equality was checked. The exact generated forward SQL and release-migration wrapper ran locally without schema remapping or editing their bytes. The local cluster was stopped afterward.

Passed:

- Local release migration and ledger insertion; migration alone changes no lead rows or cohort queue counts.
- Injected failure after the payload update rolls back the entire transaction, including trigger history.
- Changed sales fields, newly inserted protected notes, and changed same-source identity payloads each reject the stale package without retained writes.
- Full forward readback matches the manifest; dedicated fields, protected children, existing audit/history and unrelated lead rows remain unchanged.
- Open 2 → 0, Closed 1 → 1; both old duplicate IDs resolve to the original. Unrelated queue identities remain unchanged.
- All 15 saved-run projections retain recorded outcomes/categories/historical flags; cross-run unique identities 2 → 1; stored run membership/results remain unchanged.
- Exact forward replay causes no row, event, version or timestamp changes.
- Guarded inverse restores all three original lead rows, retains correction audit, and replays without further writes. Intervening sales work prevents preparing an inverse.
- Anonymous invocation of the new resolver is denied locally.
- Focused identity/repair suite: **8 passed, 0 failed**.
- Full `npm run test:access`: **passed** using isolated PostgreSQL 15/PostgREST. Covers User/Admin/private-data boundaries, JWT/anonymous denials, note ownership, saved reads, canonical notes, frozen reports, member/count agreement, stale anchors and concurrent imports. No production connection was used by these tests.

The exact clone qualifies this scoped repair and its actual mutation triggers/constraints. It is not a full database backup or replica of hosted Auth, all production RLS/grants, workers or hosting. Permission integration uses the existing isolated migration-built environment; real-role preview/live acceptance remains a release step. The earlier application/build/browser results remain in the November 6 build record; no application source changed during this qualification.

## Approval and execution boundary

Approval would authorize release of the already prepared SAM duplicate fix and this exact three-row reconciliation, following the November 6 release/repair runbook. **The production repair must wait for compatible SQL readers, frontend and worker/import logic.** Applying aliases to the old production readers alone is not an acceptable release.

Before execution, capture deployment recovery evidence, compare the approved source/artifact hashes, inspect pending SAM packages, recheck migration/function/security prestate and refresh the immediate repair baseline. If the bound baseline or evidence changed, stop and regenerate/rehearse a replacement package for review; do not modify generated SQL or bypass guards. Deploy compatible components, verify permissions and saved reads, then apply only the approved repair and verify exact readback. Keep Render Free; no keep-alive, broad schema push, report backfill or unrelated duplicate sweep.

Rollback requires compatible readers while aliases exist. The qualified inverse is evidence of recoverability, not authorization to overwrite intervening work or discard audit history. Commit/deploy, production migration and production repair remain **not executed and not authorized by this qualification request**.
