# Shared capture bodies: build qualification

Status: implementation and local qualification **passed**. Full-data migration, inverse, independent restore and final combined checks passed. Production rollout has not started.

Plan: [retained history and shared capture bodies](../../specs/done/retained-history-and-shared-capture-bodies.md). Operator details: [shared capture storage](../SHARED-CAPTURE-STORAGE.md).

## Implemented

- Expansion migrations keep the per-run table and exact original eight-field projection, add immutable shared encoded bodies with both hashes validated, and preserve the three existing insert/replay contracts.
- Backend and CLI consumers read the hydrated projection. Public/ARDOT collectors, guided source resolution, the browser SQL wrapper and source-api Edge writer use transactional capture persistence.
- Operator-only bounded backfill, verified inline clearing and reconstruction, guarded cutover/rollback, encrypted capture/catalog export, offline release preparation and a full PostgreSQL 17 data rehearsal are provided.
- Raw browser access remains denied. No history, source conclusions, acquisition scope, freshness rule or private Storage evidence path is removed or broadened.

## Verified so far

- The December 14 affected-data archive independently recovered all 11,762 capture records / 5,426 unique encoded bodies with encoded and decoded hashes matching. It remains the frozen qualification dataset; a future production release needs a current backup.
- The live browser SQL body matched its inspected standalone-access source before replacement. Its original lease, access, replay and transaction checks remain in the forward definition.
- Native PostgreSQL 17.12/PostgREST acceptance passed, including browser SQL replay/atomicity, HTTP role denials, concurrent shared-body writes and a legacy direct-writer race with no orphan body.
- The UI timeout passed both on its own and in the complete 216-test UI run. No frontend code or timeout limit changed.
- The historical scheduling cutover fixture now constructs its database from the pinned checkout's migration list and files. Its original dependency rollback, membership preservation and 41-table final manifest checks pass; the current fixture includes the additional shared-body table separately.
- The full-data PostgreSQL 17.12 rehearsal preserved all 11,762 metadata/encoded-body identities through backfill, shared-only clearing and inverse reconstruction. It uses original capture constraints and real source/run parent keys; it is not a whole-project/Auth/Storage restore.
- A separate process reconstructed the shared layout from the encrypted archive and recovered every capture with the identical complete digest. Both disposable database processes shut down successfully. The digest was 918b66edc59c4abbfb7aacee167b4d81050823d294fe41ebdfc4474d752fafe5 in all layouts and processes.

## Measured local storage

| Stage | Capture metadata + body relations, including indexes/TOAST |
| --- | ---: |
| Original inline layout | 1,937,473,536 bytes |
| Temporary inline + shared layout | 2,944,409,600 bytes |
| Cleared layout before ordinary vacuum | 2,945,998,848 bytes |
| Shared layout after ordinary vacuum | 1,034,780,672 bytes |
| Reduction | **902,692,864 bytes**, about **903 MB / 861 MiB** |

Load took 377 seconds, bounded backfill 250 seconds and bounded inline clearing 158 seconds in this isolated Windows rehearsal. These are local measurements, not provider throughput or allocated-disk guarantees. The test used ordinary vacuum only; no VACUUM FULL, table rebuild or index removal was introduced.

## Final gates and handoff

- npm run check: passed, exit 0; lint, 216 UI tests, 430 workflow tests, both SQL gates, TypeScript and Vite build. The existing bundle-size warning remains informational; no threshold was raised.
- Native PostgreSQL 17.12/PostgREST: passed, exit 0. The native fixture's original generic console engine label remains historical; its shared-capture acceptance reports the actual queried 17.12 server version.
- Historical pinned cutover regression: passed; its original exact-purpose manifest and rollback assertions were retained rather than relaxed for a future table.
- Full affected-data rehearsal and independent recovery: passed, exit 0; matching complete digests and exact bodies/metadata in all layouts.
- The offline preparer produced outputs/deployment/shared-capture-build/packages/release-7358192835d105c5.json with pinned runtime/SQL/Edge/operator hashes and recovery evidence. It marks local qualification complete and production readiness false.
- The completed implementation plan is in specs/done/. Suggested commit message: feat: share capture bodies while preserving evidence history. No commit, push or deployment was performed.

The later production release requires current encrypted recovery evidence, measured database/WAL headroom, coordinated database/backend/source-api Edge/CLI deployment and readback, worker coordination, exact current guards and post-backfill verification. The local release manifest must continue to show production readiness as unverified until those actual checks are complete.

Private receipts/logs are under outputs/deployment/shared-capture-build/. The unrelated existing CLI cache and November 9 release note were preserved.
