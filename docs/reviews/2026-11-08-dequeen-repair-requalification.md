# DeQueen repair approval package for the 17-run baseline

November 8, 2026. **Locally requalified and awaiting approval.** This package supersedes the 15-run package for execution. The earlier record remains available for comparison. [Original qualification](2026-11-08-dequeen-repair-qualification.md)

## Scope for approval

Reconcile the same three SAM notices for **Janitorial Services, DeQueen Project Office**, solicitation **W9127S27QA004**. Retain the October 7 Closed / Not interested lead and its sales data. Make the October 23 and November 4 leads resolve to it. Keep all three stored rows and all notice evidence, history, and links.

The replacement package binds the read-only production snapshot captured **November 8 at 9:33:10 p.m. Eastern**. The November 4 duplicate had a refreshed timestamp and search term, two additional intake links, two additional request links, and two new saved-run memberships. The October 7 and October 23 rows matched their earlier snapshots.

| Scoped verification | Before repair | Expected after repair |
| --- | ---: | ---: |
| Open queue | 2 | 0 |
| Closed queue | 1 | 1 |
| Stored lead rows and official notices | 3 | 3 |
| Intake links | 21 | 21 |
| Request links | 21 | 21 |
| Saved runs and stored member rows | 17 | 17 |
| Unique identities across those runs | 2 | 1 |

Both new runs resolve to the original lead in reporting. Their stored members, outcomes, categories and historical flags are preserved, as are the corresponding records for the earlier 15 runs. Existing triggers add three events and three versions to record the repair.

## Rehearsal

The exact replacement forward SQL and the reviewed release migration passed in a disposable, loopback PostgreSQL 15.15 clone of the refreshed snapshot. The clone matched all 19 scoped table definitions, 29 foreign keys, captured functions, triggers, and source rows. The previous forward SQL failed the protected intake-link guard on this clone, confirming why a replacement package was required.

The new SQL passed interruption rollback, stale sales/history/source guards, forward readback, old-link resolution, and no-write replay. All 17 run projections and their original stored rows were checked, including each of the two new runs individually. The guarded inverse restored the three original lead rows and retained the correction audit. Inverse replay and rejection of intervening sales work also passed. The local cluster was stopped after rehearsal.

All 29 previously qualified implementation and test files matched their bound hashes. The earlier PostgreSQL/PostgREST permission suite applies to those same files. This rehearsal retested anonymous resolver denial locally. Signed-in preview and live release checks remain part of the [release runbook](2026-11-06-sam-solicitation-duplicates-runbook.md).

## Exact artifacts

The private artifacts are in `C:\Users\sherr\janitorial-lead-gen\outputs\deployment\sam-solicitation-requalification-17-runs-2026-11-08\`. The `reviewed-package` directory holds the baseline, manifest, forward SQL, and release migration. The sibling `qualification.json` binds the passing rehearsal to these hashes. Keep the private snapshots, reports, and SQL out of Git.

| Artifact | SHA-256 |
| --- | --- |
| Refreshed baseline | `0e2222032b55956f145832da45f50d817f2bddc923113fd1a53b6751f0965aeb` |
| Replacement manifest | `17712489573ed66219c53404ece08e107173fdce9b2aa31498412276ad5f8539` |
| Replacement forward SQL | `4291a44cb67b2f39192b2afeb11692b77850e3e8f6d2f91a8d461d404ce11706` |
| Reviewed release migration SQL | `33d576bd245a899e6aa614531a0970043ce368fb73199aea720988323fb5c5e9` |
| Rehearsed inverse SQL | `c83f44f6673b4d2b8e16e70ad0a67c1f6f4c514b1c2892dec63fdf61225f3a5d` |

## Release boundary

Approval covers the previously qualified SAM fix and this exact replacement three-row repair. Follow the [release runbook](2026-11-06-sam-solicitation-duplicates-runbook.md) using the hashes above. Refresh the bound production baseline before release and immediately before the repair. Stop if changed evidence requires requalification. Release and verify the compatible migration, frontend, and worker before writing aliases. Keep Render Free. The rehearsed inverse is recovery evidence and requires fresh after-state and separate approval before production use.

This qualification used the existing refreshed snapshot and a local database. No commit, deploy, migration, or repair was performed in production.
