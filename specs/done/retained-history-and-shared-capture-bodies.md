# Retained history and shared capture bodies

Created December 14, 2026. Implementation and local qualification completed December 16, 2026. Production rollout remains a separate, unexecuted release step as planned. Three implementation phases.

The resumed build resolved the interrupted rehearsal with bounded hashing/timeouts and corrected the historical cutover fixture to use its pinned schema. The complete check passed: lint, 216 UI tests, 430 workflow tests, both SQL gates and production build. Native PostgreSQL 17.12/PostgREST access/concurrency/browser acceptance also passed. Full-data migration, inverse reconstruction and separate-process recovery all matched the same digest for every one of 11,762 captures / 5,426 encoded bodies.

Measured capture/body relation storage fell from 1,937,473,536 to 1,034,780,672 bytes after ordinary vacuum in isolation: **902,692,864 bytes saved**. Temporary dual storage reached approximately 2.95 GB before clearing/vacuum. These are local measurements, not current production savings or allocated-disk guarantees.

Implementation includes the source-api Edge writer discovered during caller inventory. No frontend code, timeout limits, history, private Storage paths, provider behavior, or production data was changed by this build. The December 14 encrypted archive is a frozen qualification snapshot; refresh recovery/headroom and deployment checks before production execution.

Build evidence: [qualification report](../../docs/reviews/2026-12-16-shared-capture-build.md). Release procedure: [shared capture storage](../../docs/SHARED-CAPTURE-STORAGE.md). The pinned private release package is outputs/deployment/shared-capture-build/packages/release-7358192835d105c5.json; local qualification is complete and production readiness is explicitly false.

## Prompt and objective

User prompt: "[$plan-code] please do a focused review of retained history and duplicate-body storage"

Owner's preceding clarification: alleviate unused file storage without breaking connections; retain history with continuing value rather than retaining it solely because it came from a previous iteration.

Reduce repeated capture-body storage while preserving every valuable capture, business/history record, evidence link, signature, and workflow behavior. Review which history is genuinely obsolete before proposing deletion. This plan does not authorize executing migrations, deleting history, or deploying changes during the planning pass.

The [completed file cleanup](../todo/supabase-data-and-storage-cleanup.md) removed 69 files / 33,445,411 bytes. Do not replay that deletion or include its recovery copies in a new cleanup.

## Focused review: findings and decisions

Live SELECT-only measurements at approximately 9:33 PM Eastern on December 14, 2026; Storage categorization uses the same session's verified retained-object inventory. MB/GB below are decimal. Private aggregate receipts are in outputs/deployment/supabase-cleanup/retained-history-review.json and retained-history-indexes.json. No production rows, files, indexes, or settings changed in this review.

| Area | Measured finding | Decision |
| --- | --- | --- |
| Capture table | 11,762 records; 5,426 decoded-content hashes; 1,937,809,408 total table/index/TOAST bytes | Keep all per-run capture records. Separate their repeated bodies. |
| Repeated body content | 2,045 repeated hash groups; largest group has 292 captures; 193 groups span multiple sources | Sharing bytes is appropriate; never share source identity, freshness, or coverage conclusions. |
| Body size opportunity | 4,739,550,916 logical base64 bytes, including 2,220,333,480 repeated bytes; current stored datum sizes total 1,855,900,231 bytes, with an estimated 892,824,303 bytes attributable to repeated bodies | Approximately 893 MB is a sizing estimate, not a promised disk reduction. Confirm exact encoded-body groups and savings in rehearsal. |
| Retained raw Storage copies | 3,195 objects / 939,450,077 bytes also match saved capture-body hashes | These are cross-store copies, not duplicate objects within the bucket. Existing intake/supporting-evidence paths use them. Preserve them in this plan. |
| Other retained Storage | 3,259 artifacts / 216,282,104 bytes, plus two benchmark guards / 1,657 bytes | Unique package/receipt objects are not disposable merely because their contents overlap. Existing whole-object hashes and signatures remain immutable. |
| Workflow history | 296,544 actual steps; 186,654,720 table/index bytes | Retain current step history. It supports visible logs, timing, usage attribution and recovery. |
| History still tied to unresolved runs | 202,191 steps on partial runs; 92,579 on needs_review runs; 1,192 on outcome_unknown runs | 295,962 steps, or 99.8%, belong to nonterminal parent runs. Do not age-prune or mark these runs complete to enable cleanup. |
| Completed-run history | 582 steps; 145,064 bytes of summed row datum sizes, before page/index overhead | Low storage benefit. Completed status alone does not remove business/audit value. No purge proposed. |
| Workflow indexes | Five indexes total 101,556,224 bytes; all have nonzero recorded scans | None is established as unused. Keep them. The old cursor index is explicitly retained by the sequence-index migration. |
| Other evidence tables | Interpretations 4.61 MB; extraction cache 1.75 MB; saved run results 0.24 MB | Low benefit and real consumers. Do not remove these as old-iteration leftovers. |

The dominant step phases are completed research (189,504) and revalidate (56,769). They are recorded operation attempts with distinct identities/timestamps, not proven duplicate history rows. Empty summaries still carry timing, actor, phase, outcome and diagnostic context.

The five index sizes are: primary key 11,952,128; global sequence uniqueness 7,110,656; trigger/attempt uniqueness 30,744,576; trigger/start/id cursor 31,703,040; trigger/sequence cursor 20,045,824 bytes. Uniqueness constraints also enforce correctness. Recorded use does not establish current query frequency; stats reset was null, so do not infer a measurement window or justify index removal from counters alone.

One whole-dataset exact-encoding/index detail request failed within the bounded read workflow. A separate index inventory succeeded. Whether different base64 strings encode the same decoded body remains unverified. The design below preserves exact encoded strings and handles that case without normalization.

## Retention rule from this review

Keep records that explain a saved lead, source/method decision, historical result, user action, cost, access decision, or uncertain operation. Treat schema age, an empty summary, and a repeated content hash as insufficient deletion criteria.

Before any later history purge, produce a separate manifest proving all of the following: the entire connected workflow is terminal and not resumable under current controls; no live/source/lead/usage/access/import/recovery reference needs the record; it contributes no visible log, timing or report result that must remain; and a recoverable copy exists. If deletion would remove visible history, state the exact loss and obtain the owner's retention decision before implementation. This review establishes no such deletion set.

## Recommended storage design

Use a small relational shared-body table in the existing PostgreSQL database. Keep procurement_public_captures as the per-run metadata table and preserve its run_id primary key and source/run foreign keys. This avoids a new network dependency or database/Storage two-phase commit for capture writes.

Proposed forward-migration objects:

- public.procurement_capture_bodies: encoded_sha256 key, decoded content_sha256, exact content_base64, and encoded length. Validate bounded decoding and both SHA-256 identities. Use encoded SHA-256 as the key so legacy base64 line wrapping or other valid encoding differences remain byte-for-byte recoverable. Compare actual bytes on a key conflict; fail on a conflicting body rather than overwrite it.
- procurement_public_captures.body_key: nullable during expansion, required after backfill, referencing the shared body. Enforce agreement between the capture's decoded hash and its body's decoded hash, preferably with a composite foreign key and the corresponding small unique constraint on the body table. Retain the old inline column during the rollback window.
- A service-only, security-invoker read view with an explicit projection of the original eight capture fields. Hydrate content_base64 from the body table, falling back to the inline column during transition. Do not expose body_key in existing packet/export shapes. Verify null/missing-body handling instead of silently omitting a capture.
- One server-only transactional write function used by backend writers and the existing authenticated-browser SQL function. It validates bytes, stores or verifies one shared body, then persists the per-run metadata under the caller's existing conflict semantics. Start with dual inline/shared writes for compatibility; switch to shared-only writes at the qualified cutover.
- RLS and explicit grants: deny anon/authenticated access to bodies, hydrated views, and write functions; grant only existing trusted service/operator access. Do not rely on view ownership to bypass RLS or expand browser permissions. If a SECURITY DEFINER writer is necessary, use an empty search_path, fully qualified objects, and restricted EXECUTE grants.

Conceptual write flow, not deployable SQL:

```text
validate incoming encoding, decoded hash, bounds and required metadata
preserve this caller's insert / ignore-existing-run / replay-denial contract
begin transaction
  insert immutable exact encoded body or verify an identical existing body
  insert per-run metadata referencing that body
  preserve retrieved_at default when omitted; never renew an existing timestamp
commit
read back through the original capture shape and existing evidence checks
```

Preserve cross-source metadata even when the private body is shared. requestPublicCapture must retain its current request/county-parent scope, source and URL checks, original retrieved_at, 30-day reuse limit, host/type/byte validation and completed-run predicate. Storage deduplication must not introduce cross-run acquisition reuse or skip a source fetch.

### Alternatives considered

- Replacing the existing table with a same-name writable joined view appears smaller but is not a transparent compatibility change: code currently performs inserts and onConflict upserts, SQL functions use the table's row type, and exports/native fixtures address it directly. Do not assume rewrite rules or INSTEAD OF triggers preserve all these contracts. PostgreSQL documents restrictions on ON CONFLICT with insert/update rules: [PostgreSQL 17 CREATE RULE](https://www.postgresql.org/docs/17/sql-createrule.html).
- Moving all bodies into Supabase Storage would require transactional outcome reconciliation, bulk-read/latency changes and a new recovery contract. Keeping the existing compression behavior is a smaller first implementation. PostgreSQL already compresses large text through [TOAST](https://www.postgresql.org/docs/17/storage-toast.html).
- Deleting the 939 MB of raw Storage copies could break artifact paths and direct operator downloads. It needs a separate consumer/backup compatibility design; do not include it as an automatic second step or add its size to this plan's savings estimate.
- Changing compression algorithms, removing history indexes, introducing generic chunk storage, and adding an automatic garbage collector are outside this focused change.

## Implementation phases

### Phase 1: qualify exact compatibility and recovery

1. Refresh size/count/hash measurements and enumerate every capture read/write/export caller using rg across scripts, SQL, tests and fixtures. Record current grants, policies, constraints, defaults and stored-function definitions. Use the current migration chain, not the baseline alone.
2. Inventory exact encoded-body hashes in bounded run_id pages using the existing export inventory conventions; compute decoded identities and reject inconsistent bytes or hashes. Do not repeat an unbounded multi-GB hash query. Establish actual unique encoded-body count and modeled savings.
3. Build an isolated PostgreSQL 17 rehearsal from approved affected-schema/data exports. PostgreSQL 15/PostgREST integration tests remain useful but do not substitute for the hosted version's storage/restore measurement. Preserve existing backup sources and private evidence.
4. Capture compatibility fixtures for insert success, duplicate-run error, guided-source ignoreDuplicates/readback, browser replay denial, omitted timestamps, packet hashes, complete exports and unknown-commit reconciliation. Establish the actual default/explicit permissions for service, anonymous, User and Admin callers.
5. Measure available database disk, local backup capacity, temporary duplication/WAL and locking before choosing backfill batches. Shared-body backfill temporarily adds data before old inline bodies can be cleared. Do not infer authorization for plan upgrades, a new project, or infrastructure changes.

Exit: reviewed consumer list, exact-body baseline, recoverable affected data/schema, and a successful isolated compatibility prototype. Pause only a dependent implementation decision if a real external capture reader/writer cannot be migrated; document the consumer and impact.

### Phase 2: implement shared bodies and migrate all consumers

1. Add a forward expansion migration with the body table, optional metadata pointer, restricted read view, and compatibility write function. Keep existing inline data and old metadata constraints valid. Never edit applied migrations.
2. Add focused capture persistence/read helpers (for example scripts/lib/capture-store.mjs) that preserve filtering, stable run_id ordering, pagination bounds, standardized errors and explicit old-field projections. Avoid hiding this change in the generic rows helper or changing unrelated tables.
3. Migrate these backend consumers: known-source-collection.mjs, guided-source-resolution.mjs, official-link-discovery.mjs, hosted-workflow.mjs, hosted-browser.mjs, hosted-discovery.mjs, and public-capture-reuse.mjs. Include savedContentChange reads and both known-source collector write branches. Keep parser/review functions consuming the same hydrated capture objects.
4. Migrate CLI read paths in scripts/known-source-workflow.mjs, known-source-review.mjs, ardot-review.mjs, verify-public-methods.mjs and verify-state-listing.mjs. Re-run the complete reference search to catch additional consumers; this list is a starting inventory, not an allowlist.
5. Replace capture insertion inside record_procurement_browser_capture via a new forward definition derived from its latest standalone-access migration. Keep all handoff, lease, route, run creation, replay-denial and transaction behavior. The live reconcile_procurement_county_reads function only tests metadata existence; preserve it unless the final design proves a change necessary.
6. Update scripts/export-procurement-capture-bodies.mjs and scripts/sql/install-procurement-capture-export.sql to read hydrated exact strings. Preserve export cursors, within-capture part resumption, encoded/decoded SHA-256 checks and operator-only permissions. Update scheduling backup inventory/recovery helpers to include the body table and read the compatibility projection. Keep historical fixed cutover scripts as dated evidence; do not make old one-shot operations runnable against a new release by casually rewriting them.
7. Update native access/known-source fixtures and the local-access migration list. The restricted import rehearsal table list currently excludes captures; do not expand its authority or alter its schema digests unless an actual dependency requires it.
8. Prepare a separate guarded cutover migration/operator package to enable shared-only writes, clear verified inline duplicates and tighten pointer constraints. It must fail clearly if backfill or consumer readiness is incomplete; a generic migration command must not silently launch the bulk backfill or clear bodies.

Preserve distinct conflict contracts: ordinary collectors reject duplicate run inserts; guided source resolution ignores an existing run then verifies readback; browser capture explicitly rejects already-saved attempts. A new universal upsert must not flatten these differences. Roll back newly inserted body rows when the corresponding metadata transaction fails; handle concurrent same-body/different-run writes and per-run races without leaving unreferenced bodies.

### Phase 3: rehearse migration, qualify release, and measure

1. Backfill body pointers in bounded, resumable run_id batches with row and byte budgets. Verify the exact encoded hash, decoded hash, metadata and current body before each batch commits. Keep all inline strings until every reader/writer/export is qualified. No source re-fetch, inference, or import is needed.
2. Test a realistic subset followed by the full approved affected-data clone. Measure actual heap/TOAST/index totals, peak working space, read latency and export throughput. Compare against the 893 MB estimate; report observed savings rather than guaranteeing it.
3. Verify identical capture run IDs, source IDs, URLs, content types, timestamps, exact base64 bytes, decoded bytes, packet identities, interpretations, source decisions, lead evidence links, history pagination/timing, usage links and unresolved states. Shared storage must not make missing evidence appear as a successful empty result.
4. Verify restore in a separate process/isolated database with the body table, capture metadata, grants and functions. Rehearse inverse migration: reconstruct exact inline bodies and verify all rows before enabling the older runtime. Keep encrypted affected-data backups and the tested inverse package; after inline clearing, rolling back only the application is unsafe.
5. Run the applicable repository and native access gates below. Prepare a concrete production runbook with pinned backend/migration versions, current backup/restore evidence, storage headroom, bounded batches, exact pre/post guards, old-CLI exclusion, worker coordination and recovery. Production execution is a later explicit release step; this planning invocation performs none.
6. During that separately authorized release, apply expansion, deploy qualified hydrated consumers/dual writes, backfill and verify, then perform the short coordinated switch to shared-only writes and inline clearing. Recheck active work immediately before the switch using existing release coordination, without mass-resuming or marking historical work complete. Revoke superseded direct service-role insert privileges only after every trusted caller has moved; preserve browser denial boundaries throughout.
7. Report logical-body reduction, actual relation-size changes and reusable database space separately. Ordinary deletion/update does not promise a smaller allocated disk; [Supabase's size guidance](https://supabase.com/docs/guides/platform/database-size) explains that distinction. Do not add VACUUM FULL, a table rebuild, index removal or service interruption without a separately qualified maintenance decision.

## Testing strategy

- New SQL/native tests: one encoded body shared by distinct runs/sources; exact encoding variants; both hashes validated; tampered/conflicting bytes; transaction rollback; concurrent writes; each existing replay/conflict policy; missing/invalid body reference; timestamp default preservation; anonymous/User/Admin denial; existing service-only boundaries.
- Existing targeted suites: tests/public-capture-reuse.test.mjs, known-source-sql.test.mjs, known-source-workflow.test.mjs, portal-session.test.mjs, procurement-capture-export.test.mjs, admin-history.test.mjs, plus actual affected discovery/collector suites identified by the consumer search. Retain direct sequence pagination and timing/report regressions; they are not cleanup targets.
- Add bounded backfill replay/resume, partial failure, changed source baseline and inverse/restore tests. A failed or outcome-unknown batch is reconciled before retry; it must not null inline data whose shared copy was not verified.
- Run npm run check and npm run test:access after implementation. Include PostgreSQL 17 affected-data migration/restore measurement before release qualification. No frontend behavior is being changed; use existing UI/history read acceptance to verify unchanged results rather than introducing a new UI flow.
- Review-pass validation: document links and git diff whitespace checks only; no application changes or production writes occurred. Aggregate live measurements and the current code/SQL consumers supply this review's evidence.

## Success criteria and remaining decisions

- Every original capture/history/business record remains addressable with the same meaning and exact bytes. Existing evidence paths, packet/signature identities, timestamps, freshness rules, imports, schedule behavior and role boundaries remain intact.
- One shared row exists per exact encoded body; concurrent duplicates do not create extra rows. No capture can reference absent or mismatched content.
- No unqualified direct capture reader/writer/export remains at inline clearing. The complete affected backup restores independently, and inverse migration reconstructs the old runtime's required shape.
- Measured capture storage drops in rehearsal and production without material read/export regressions; actual freed/reusable bytes are reported separately from logical estimates and allocated disk.
- History is not purged in this implementation. Any future user-visible retention loss requires a concrete retention decision. Keep current partial/needs_review/outcome_unknown work and usage-linked steps.
- Remaining implementation unknowns: exact encoded-body cardinality, affected-data recovery coverage and migration headroom, full current consumer/grant inventory, and measured migration/read performance. Resolve in phase 1; do not use incomplete historical backups as proof.
- Preventing redundant directory wrapper uploads is a separate small follow-up: resolveOfficialDirectory invokes capture before it saves the complete packet, so removing that callback can also change failure/crash evidence retention. Specify that behavior before changing it. This plan does not introduce an automatic deletion scheduler or cross-store artifact fallback.

Next: verify current production recovery/headroom and deployment readiness, review the pinned release package, then execute the separately authorized coordinated rollout/backfill. Do not repeat this implementation build or replay the earlier file cleanup.
