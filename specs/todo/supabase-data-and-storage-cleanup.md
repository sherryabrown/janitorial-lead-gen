# Supabase data and Storage cleanup

Requested December 14, 2026. Status: confirmed unused-file cleanup completed and verified December 14, 2026, 9:30 PM Eastern. Retained in specs/todo at the owner's requested location as the cleanup record and reference for any separately scoped follow-up.

Owner clarification: alleviate unused file storage without breaking connections. Retain history with continuing business/operational value, rather than retaining it solely because it came from a previous iteration. This does not authorize arbitrary age-based evidence deletion or capture-storage redesign.

## Goal and authorization

The owner requested that the cleanup findings be saved here and cleanup proceed. Remove confirmed unnecessary data/files while preserving application behavior, business records, evidence, and recovery. Existing unrelated working-tree changes are outside scope.

## Original findings

These are historical measurements, not current usage or confirmed reclaimable space:

| Area | Evidence | Action |
| --- | --- | --- |
| Capture bodies | November 1 backup: 3,985 capture records, 1,680 unique bodies | Measure repeated bytes and dependencies. Shared-body storage requires a separately scoped backend/schema change; do not delete duplicate capture records. |
| Private Storage | October 28 backup: 2,013 objects, 364,874,247 bytes | Identify unreferenced artifacts, confirmed test files, browser benchmarks, and expired sessions. Verify all references and recovery before removal. |
| Workflow diagnostics | October 29 inventory: 63,449 workflow steps | Measure size and age. Retention changes affect history/troubleshooting and need an explicit retention decision. |
| Legacy objects | Historical spin_* tables, older functions and other application tables may remain | Verify all consumers and dependencies. Existing guidance preserves spin_* tables; age/empty tables are not grounds for removal. |

Preserve leads, contacts, notes/edits, stage history, source registry, active schedules, saved results, unresolved/outcome-unknown jobs, import reconciliation evidence, profiles/Auth, operational ledgers, and referenced evidence. Do not rewrite applied migrations or remove local backups.

## Execution phases

1. Obtain a read-only current inventory of database/table/index sizes, row counts, Storage bucket/prefix sizes, and candidate ages. Use existing credentials without logging secrets. Avoid linked CLI database operations that initialize login roles.
2. Trace Storage references through relational columns, JSON/checkpoints, evidence packets, saved import packages and nested artifacts. An absent foreign key does not prove a file is unused. Expired sessions and benchmarks still require reference checks.
3. Build an exact candidate manifest with identity/version/hash, reason, bytes, dependency checks and recovery coverage. Exclude active work and recheck candidates immediately before deletion.
4. Verify recoverable copies of affected data/files. Historical backup receipts are supporting evidence, not proof that new candidates are backed up.
5. Remove only confirmed unnecessary candidates within the authorized scope. Delete Storage files through the Storage API, never by deleting storage.objects metadata. Use bounded batches, no blind retries, and reconcile uncertain outcomes.
6. Verify removed identities, preserved business/history counts and references, and read-only application health. Record actual removals and measured savings. Database deletes may create reusable space without shrinking allocated disk; do not run VACUUM FULL or change infrastructure as inferred cleanup.
7. Record the completed cleanup and any remaining opportunities here, preserving the owner's requested specs/todo location.

## Current execution record

- Initial restricted-environment Management API attempt could not access the normal Supabase CLI credential. The restricted database connection returned ENOTFOUND.
- Existing operator access worked outside the restricted execution environment. Live database size: 2,237,844,627 bytes. Capture table including indexes/TOAST: 1,937,809,408 bytes. Workflow steps: 186,654,720 bytes (296,543 estimated live rows).
- Capture aggregate: 11,762 records, 5,426 unique bodies; 4,739,550,916 base64 bytes, including 2,220,333,480 repeated bytes. These logical bytes are not physical disk savings. No capture rows changed.
- Private Storage: 6,523 content-addressed artifacts (1,189,177,592 bytes) and two browser benchmark files (1,657 bytes).
- Scanned public table text/JSON/array columns for full content hashes, excluding capture base64 bodies. Of 6,525 Storage objects, 6,204 had a direct database hash reference. The remaining 321 totaled 56,424,325 bytes and required additional investigation.
- Browser benchmark intent files prevent startup replay (scripts/lib/browser-feasibility.mjs and scripts/workflow-server.mjs). Preserve them as operational guards; they are not disposable test leftovers.
- Live jobs include pending/running, blocked/partial, and 14 outcome-unknown records. Preserve workflow and reconciliation evidence.
- Private scan metadata and classification outputs are under Git-ignored outputs/deployment/supabase-cleanup/. No credential or artifact contents are printed or committed.

## Completed cleanup

| Removed files | Count | Bytes | Reason |
| --- | ---: | ---: | --- |
| Superseded preparation packages | 6 | 22,009,224 | October 6-7 initial implementation packages with no current database, nested-artifact, stored-code, scheduler, migration, or scanned local-material reference |
| Redundant standalone directory-page wrappers | 63 | 11,436,187 | Their complete bodies remain in referenced evidence packets or capture records; the separate wrapper objects have no consumers |
| Total | **69** | **33,445,411** | About **33.4 MB / 31.9 MiB** removed from Supabase Storage |

The resolver writes both individual page wrappers and a resolved-directory packet containing the same complete pages. Source inspection and hash-verified retained-body comparisons proved the 63 removed wrappers were redundant; no directory history was discarded.

Reference checks covered:

- Current public database text/JSON/array fields and content hashes, including historical workflow checkpoints.
- Every candidate artifact's outgoing artifact paths and 3,011 retained generated-artifact/benchmark files for nested content hashes. Source documents already identified by saved capture hashes were retained directly.
- Stored function/view definitions, Cron commands, and migration statements; no additional application schemas were present.
- Scanned local source, specs, docs, tests, and operator outputs. Encrypted/binary archives and CSV/log files were excluded from local text scanning. Forty-four candidates with local text references were preserved.
- An immediate pre-deletion repeat of database/catalog references, the entire Storage identity/version/size inventory, and active worker leases. Inventory was unchanged and active leases were zero.

All 69 files were downloaded, checked against their content-addressed SHA-256 identities, encrypted using Windows DPAPI, then decrypted and hash-verified by an independent process. Recovery copies remain in outputs/deployment/supabase-cleanup/recovery-20261215T022711556/. This proves byte recovery under the existing Windows account; it is not an offsite or full Storage-service restore.

One exact Storage API deletion removed the manifest; no SQL metadata deletion, database row deletion, automatic retry, schema migration, application change, schedule change, or deployment was performed.

## Verification results

- All 69 removed object IDs and paths are absent.
- Every one of the **6,456 retained objects** has its original identity, name, version, and size.
- Remaining private Storage is **1,155,733,838 bytes**, approximately **1.16 GB / 1.08 GiB**.
- Protected pre/post counts match: 339 leads; 2 notes; 1 note edit; 17 stage changes; 0 lead links; 15 schedules; 33 profiles; 11,762 captures.
- Supabase lead REST reads succeeded after cleanup. Two retained referenced artifacts downloaded successfully and matched their content-addressed SHA-256 hashes.
- No application source changed, so app tests/build were not needed. Operator PowerShell syntax checks and independent encrypted-byte recovery passed; live database/Storage verification supplied the cleanup acceptance checks.
- Exact manifest, backup verification, one-time deletion receipt, pre/post inventory, and connectivity receipt are private under outputs/deployment/supabase-cleanup/.

## Retained data and follow-up boundaries

- Nested links and local recovery references accounted for most apparent orphans. These files remain connected and were preserved.
- Eleven otherwise unreferenced files total only **12,376 bytes**: signed capture/reuse records, repair/audit records, an access diagnostic, and unidentified content. Their provenance/security or unique-evidence value is not disproven; deleting them offers negligible savings.
- Browser benchmark intent/result files remain because the intent prevents startup replay.
- Referenced evidence, saved import/recovery packages, active/blocked/partial work, and outcome-unknown records retain current operational value. An older creation date is not evidence of a superseded connection.
- Most database space is capture bodies. Sharing duplicate bodies could reduce storage while retaining every capture/history record, but requires a dedicated compatibility migration and backend work. No such change was included in this file cleanup.
- Workflow log retention, removal of connected older history, and dropping legacy database objects remain outside this completed unused-file cleanup; assess actual consumers and historical value before proposing exact removals.
- The directory resolver still writes redundant page wrappers (scripts/lib/official-directory.mjs and scripts/lib/hosted-discovery.mjs). A focused future change can prevent that accumulation while preserving the complete directory packet, callback contracts, error handling, and evidence verification. No startup cleanup job or automatic deletion was introduced.

## Supporting records

- [Backup evidence](../../docs/reviews/2026-10-28-scheduling-backup-rehearsal.md)
- [Manual export inspection](../../docs/reviews/2026-10-29-manual-backup-inspection.md)
- [November release and preserved data](../../docs/reviews/2026-11-01-scheduling-production-release.md)
- [Database/history preservation guidance](../../docs/CODE-REVIEW-GUIDE.md)
- [Supabase Storage deletion requirements](https://supabase.com/docs/guides/storage/management/delete-objects)
