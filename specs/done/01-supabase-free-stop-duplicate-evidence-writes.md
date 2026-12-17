# Stop duplicate evidence writes on Supabase Free

> I want to stay on the Free version because I think there are a LOT of unnecessary things going on with storage. PLEASE REVIEW THE CODE AND MAKE THE PLAN FOR CHANGES. Did you already do this? Do I need to run the build code next? if not, what is the next step

**Build status:** Local implementation passed `npm run check` (216 UI and 434 workflow tests, SQL checks and production build) and the native PostgreSQL 17/PostgREST access suite. Production rollout is pending.

**Decision:** Stay on Free. This is the first build. It stops confirmed sources of new duplicate file bytes while preserving existing paths, captures, reviews and imports. It can start before deciding where to archive older evidence. Production deployment and object removal are subsequent operator steps. [Emergency audit](../todo/supabase-fair-use-emergency-and-storage-retention.md) and [database capacity plan](../todo/02-supabase-free-compact-and-tier-capture-evidence.md).

The December 16 audit found 3,329 file objects totaling 981.1 MB whose hashes match database captures. Of 42.5 MB of file bytes added in three days, 41.7 MB matched database captures. That quantifies the overlap. The removable cohort still needs a reference and recovery audit.

## Phase 1 — Remove writes with no independent reader

- In `scripts/lib/hosted-discovery.mjs` (`resolveDiscoverySeed`), the resolver callback saves each page wrapper. The next write saves the resolved or blocked packet with the complete `pages` array. The callback discards each returned file path. Keep the separate `resolveOfficialDirectory` callback contract for other callers. Change the hosted caller to persist the packet once, after verifying the references to the packet and that a crash during the directory fetch does not use a standalone wrapper as its only recovery record. If necessary, reuse the existing checkpoint to persist a referenced partial packet before eliminating wrappers. Preserve blocked and municipal fallback evidence.
- In `scripts/lib/official-link-discovery.mjs`, the successful public-link capture uploads `capture.body` and then saves the exact same bytes through `writeCapture`. The immediate reader calls `captureRow`, and the upload result is discarded. Audit consumers that construct `artifacts/<content_sha256>` without a stored path, especially `supporting-capture.mjs`. Once those consumers are covered by Phase 2 or proven outside this cohort, suppress the redundant upload. Keep the sequence of committed capture, run status and checkpoint updates. A failed or uncertain write still follows the existing reconciliation route and does not fetch the source again.

## Phase 2 — Keep saved raw file paths working

- `scripts/lib/hosted-workflow.mjs` stages interpretation intake by uploading each packet page and passing its returned path to `planInterpretationIntake` in `known-source-workflow.mjs`. Saved evidence stores `local_path`. Signed supporting receipts in `supporting-capture.mjs` bind that path, and public-linked-document, browser and import code use private artifacts for other purposes. Preserve the exact path string and packet schema. Audit constructed paths, signed/nested references, direct Storage downloads and any externally issued links before assigning a path to alternate storage.
- Add a distinct capture-backed path writer and reader. Compose them with `artifactStore` at the trusted worker entry point, keeping its generic `put` upload and uncertain-write readback unchanged. Avoid an import cycle between `hosted-store.mjs` and `capture-store.mjs`. Keep lookup service-only. A small mapping keyed by the existing path digest can pin the registered shared body through the existing composite body identity. Verify its decoded digest, length and referenced body before returning an alias. Use ordinary Storage when there is no verified durable body. Keep sessions, receipts, manifests and non-capture documents on their existing file path. Avoid scanning the full capture table to read an artifact.
- For explicit verified aliases, resolve the body by key, decode and hash the returned bytes against `artifacts/<sha256>`. Legacy file reads retain the hash check. An absent file may resolve through a registered alias; permission failures, corrupt bytes, unknown paths and timeouts remain visible errors. Fail closed if a verified alias loses its body. Put an alias behind a rollout flag or equivalent switch and keep the old objects until every reader is upgraded. Where a signed URL requires a real bucket object, retain that object until its authorized delivery path is migrated. Protected review, download, cache and import behavior stays the same.

Example intended write flow:

```text
path = artifacts/<digest of packet page bytes>
if a committed run resolves to that exact immutable body:
    register and verify the protected mapping
    return path
otherwise:
    store the bytes using the current private artifact writer
```

## Phase 3 — Qualification and release handoff

1. Extend existing fixtures in `tests/public-source-discovery.test.mjs`, `tests/official-link-discovery.test.mjs`, `tests/hosted-workflow.test.mjs` and `tests/supporting-capture.test.mjs`. Demonstrate resolved and blocked packets, replay after interruption, legacy file reads, identical path and bytes through an alias, missing/unverified/corrupt data, role denials and unchanged signed receipts and intake payloads. Check exact object-write counts for the confirmed duplicate paths. Run `npm run check` and native access checks if adding a database mapping.
2. Rehearse a small old/new cohort locally. The build is done when confirmed duplicate writes can stop and representative workflow evidence resolves exactly in both layouts. No production file deletion is required for build acceptance.
3. For production, deploy readers before writers or removal. Re-scan relationships with current protected data, make exact encrypted backups, verify independent restore, then produce a small exact deletion manifest for owner review. Start with proven-unused wrappers or exact aliases with fully migrated consumers. Use the Storage API and verify every kept path afterward. Measure actual Storage bytes and the organization’s billing meter separately.

## Operator handoff

1. Apply only `20261216000100_capture_artifact_paths.sql` after confirming the existing shared body expansion and reloading the API schema cache. Deploy the worker with `PROCUREMENT_CAPTURE_ARTIFACTS=read` first. The default `off` preserves the old artifact access behavior. Read mode supports registered aliases while still writing files through the existing paths.
2. Verify service-only registration and resolution, browser denials, and an authorized evidence read of both a file and a registered capture-only path. Confirm that the missing-object response from the production bucket matches the supported explicit not-found codes. Check for any external reader using a literal bucket URL. Then enable `PROCUREMENT_CAPTURE_ARTIFACTS=write` and validate a representative discovery and interpretation. Discovery writes the capture and mapping atomically. Interpretation keeps uploading a file when a legacy capture has no verified shared body. Registry writes are keyed by digest and idempotent.
3. Keep the alias reader enabled if switching back from write to read mode. Before reverting to an older worker with no alias reader, rehydrate and verify any missing file objects for registered paths. Encrypt a current export of the alias rows and affected capture bodies and rehearse restoring the bodies first and their mappings second. Start an exact old-object removal pilot only after those checks and reference review. The build includes no generic deletion job or blanket conversion of existing file paths.
4. The separate, interrupted shared-body backfill pins earlier runtime file hashes. Reconcile and resume that operation using its pinned release checkout and manifest. Do not replace its manifest hash to work around the file changes in this build.
