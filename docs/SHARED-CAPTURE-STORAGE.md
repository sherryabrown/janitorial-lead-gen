# Shared capture-body storage

This change preserves every capture and its original run/source identity, URLs, content type, timestamp and exact base64 string. Identical encoded bodies share one PostgreSQL row. It does not delete workflow history or private Storage objects, change acquisition reuse, or automatically deploy/backfill production.

## Layout and compatibility

- `procurement_public_captures` remains the per-run metadata table. `body_key` and the decoded hash reference the immutable shared row.
- `procurement_capture_bodies` stores one exact encoded body per SHA-256. A second hash validates decoded bytes. Encoding variants stay distinct, preserving old export bytes.
- `procurement_capture_reads` returns the original eight fields. During expansion it can read an older inline-only capture. A pointer never silently falls back to inline content if its shared body is missing.
- `store_procurement_capture` preserves ordinary duplicate errors and the guided-source ignore-existing policy. The browser SQL wrapper keeps its existing replay denial. An old direct writer can race the new RPC during expansion without leaving an orphan body.
- Browser roles cannot read raw bodies or execute capture writes. New bodies are readable by the trusted service role and writable only through the transactional function. Operator backfill/inline rewrite functions are denied to the service role too.

Both migrations are expansion-only: they keep legacy inline bodies and dual writes. **They do not reclaim storage by themselves.** Existing non-insert metadata privileges are retained; cutover closes only the superseded direct INSERT grant.

## Qualification and private evidence

The full-data harness is `tests/integration/shared-capture-storage.mjs`. It requires an explicitly supplied encrypted capture archive, its recovered key and affected catalog on stdin; it cannot fall back to production. Its PostgreSQL 17 server binds to localhost and stops on exit. It checks original constraints, hydrated hashes, bounded backfill/clearing, inverse reconstruction and a second-process restore into the shared layout.

Hash verification also uses bounded pages (up to 50 rows / 16 MB), reports progress, and rejects missing bodies or a changed row count. Local database statements have a 60-second timeout. Historical release tests load the schema from their pinned checkout so future storage tables cannot invalidate an older release's exact table manifest.

The affected-data clone represents unchanged source/run parents by their real key sets. It is not a complete project/Auth/Storage restore. Its size benchmark uses native PostgreSQL 17 and ordinary VACUUM in isolation; do not interpret it as an approved production maintenance command or a guaranteed allocated-disk reduction.

Current build evidence and encrypted recovery references are under Git-ignored `outputs/deployment/shared-capture-build/` and `outputs/deployment/scheduling-backup-readiness/`. No archive keys or connection secrets belong in source control or command arguments.

Required gates:

```powershell
npm run check
$env:ACCESS_TEST_PG_BIN = '<qualified PostgreSQL 17 bin directory>'
npm run test:access
```

The native access gate covers real PostgREST RPC responses (including successful HTTP 204 for void writes), role denial, concurrent same-body writes and a legacy direct-insert race. The Edge regression executes the actual source-api handler with isolated dependencies, including uncertain-write replay denial.

## Prepare a reviewable release package

After repository/native/full-data/independent restore gates pass, record their observed exit codes in the private `qualification.json`, then run:

```powershell
node scripts/prepare-shared-capture-release.mjs
```

The offline preparer verifies the recovery receipts and pins SQL, backend, CLI, Edge and operator assets. The resulting manifest has `production_readiness_verified: false`. This is a concrete local qualification package; it does not authorize deployment.

Before a separately authorized production release, capture and verify:

1. Current encrypted capture data and affected schema/ACL/function definitions. `scripts/export-scheduling-management-backup.ps1 -CaptureChunks` exports exact original or hydrated strings and verifies independent recovery. `-CaptureCatalog` exports the current capture/body/view definitions and permissions without depending on the retired membership table. The older generic `-RecoveryMetadata` path is historical and is not this feature's recovery gate.
2. Database disk/WAL headroom for temporary inline-plus-shared duplication. Local disk capacity or a logical savings estimate is not provider headroom. Do not change plans/infrastructure to manufacture a pass.
3. The pinned backend and every CLI capture consumer, the SQL browser writer, and the **source-api Edge Function**. The Edge writer is an additional deployment component; backend rollout alone is insufficient. Preserve current Edge configuration and server authorization behavior.
4. Exact current capture metadata/encoded/decoded hashes and protected lead/history/schedule/profile baselines. Repeat bounded hash verification and catalog/policy checks after any intervening changes. Confirm no unreferenced shared rows or mismatched pointers.
5. Existing release coordination for workers, active leases and in-flight requests. Keep unresolved work and scheduler configuration; do not mark jobs complete, resume old work, or trigger source collection as a smoke test.

Record the actual current backup-manifest path/hash, observed production-readiness evidence and current pinned asset hashes in the reviewed release manifest. Set readiness only when those checks are complete. A new backup or changed executable asset requires a newly reviewed package; local historical receipts do not stand in for current production evidence.

## Expand, backfill and switch

Apply `20261214000100_shared_capture_bodies.sql` and `20261214000200_shared_browser_capture.sql` through the established migration process, then deploy the qualified backend/Edge/CLI consumers. Install/update `scripts/sql/install-procurement-capture-export.sql` explicitly after expansion. The exporter remains operator-only and preserves within-capture cursors and 8,000-character parts.

Reload the PostgREST schema cache after expansion (`NOTIFY pgrst, 'reload schema';`) and verify the new view and RPC are visible before switching their consumers.

Before changing bodies, verify new capture reads and writes, the eight-field packet shape, browser capture/replay behavior, old CLI exclusion and current role policies. Old direct writes can coexist during expansion but must be retired before the shared-only switch.

The explicit maintenance tool defaults to SELECT-only status **after expansion**:

```powershell
pwsh -NoProfile -File scripts/shared-capture-maintenance.ps1 -Mode Status
```

For reviewed production mutations, use the exact readiness-verified package. An operation ID owns one mode and its durable cursor; start with one batch, inspect its receipt, then continue the same operation with up to 25 batches per invocation:

```powershell
pwsh -NoProfile -File scripts/shared-capture-maintenance.ps1 -Mode Backfill -ReleaseManifest '<reviewed manifest.json>' -OperationId capture-backfill-001
pwsh -NoProfile -File scripts/shared-capture-maintenance.ps1 -Mode Backfill -ReleaseManifest '<reviewed manifest.json>' -OperationId capture-backfill-001 -MaxBatches 25
```

Each transaction scans at most 50 captures / 16 MB of encoded bodies. It retains inline content, checks identities, shares a verified body and advances by run_id. Replayed committed batches are safe; the tool will not replay an attempted batch whose commit is unknown. Keep its intent and inspect the exact recorded run range, current body keys/hashes and catalog state through a read-only query before reconciling its local state. Do not delete an intent or choose a fresh operation ID to bypass uncertainty. Concurrent rows with earlier UUIDs are caught by the final completeness check, not assumed covered by an old cursor.

Once the current bounded comparison and readiness checks pass and workers are coordinated:

```powershell
pwsh -NoProfile -File scripts/shared-capture-maintenance.ps1 -Mode Cutover -ReleaseManifest '<reviewed manifest.json>' -OperationId capture-cutover-001
pwsh -NoProfile -File scripts/shared-capture-maintenance.ps1 -Mode Clear -ReleaseManifest '<reviewed manifest.json>' -OperationId capture-clear-001 -MaxBatches 25
```

Cutover verifies complete pointers and no active worker lease, requires exact release/backup SHA-256 settings, then switches the server-owned write function, requires body pointers and revokes direct INSERT. It performs no bulk clearing. Each Clear batch locks the selected metadata rows and removes an inline copy only if its current exact string matches the hash-verified shared body. Changed/unverified bytes stop the batch with no partial commit.

After completion, verify all captures remain; every hydrated encoded/decoded hash and metadata value matches; packet/import identities and Storage evidence links still resolve; role denials remain; and visible logs, timing, usage and unresolved states match. Report relation bytes, reusable space and allocated disk separately. There is no automatic VACUUM FULL, table rebuild, index removal, Storage deletion or cleanup scheduler.

## Recovery

After inline clearing, **application-only rollback is unsafe**. Coordinate writers, inspect uncertain operations, and reconstruct verified exact inline copies in bounded Restore batches first:

```powershell
pwsh -NoProfile -File scripts/shared-capture-maintenance.ps1 -Mode Restore -ReleaseManifest '<reviewed manifest.json>' -OperationId capture-restore-001 -MaxBatches 25
pwsh -NoProfile -File scripts/shared-capture-maintenance.ps1 -Mode Rollback -ReleaseManifest '<reviewed manifest.json>' -OperationId capture-rollback-001
```

Verify all original inline hashes/metadata before enabling the older runtime. The rollback guard refuses any missing inline body, restores NOT NULL/default write mode/direct INSERT and leaves the shared table/view/pointers intact. This retains recovery evidence and supports a qualified retry without destructive schema reversal.
