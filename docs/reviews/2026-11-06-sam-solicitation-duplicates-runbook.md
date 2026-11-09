# SAM duplicate release and DeQueen repair runbook

Prepared November 6, 2026. **All production steps below are NOT EXECUTED by this build.** A new release/repair request is required. No commit, push, deployment, production migration or repair is implied by this document. Keep Render Free and existing dispatch/hosting configuration; do not add keep-alive traffic.

## Local verification and artifacts

See [build verification](2026-11-06-sam-solicitation-duplicates-build.md). The one new migration is `supabase/migrations/20261106000100_sam_solicitation_canonical_reads.sql`. Existing migrations must not be rewritten/reapplied. There is no table/data backfill.

From the repository root, the local checks are:

```powershell
npm run lint
npm run test:app
npm run test:workflow
npm run test:sql
npm run test:access
npm run build
```

Optional isolated browser checks (start the preview in a separate terminal, stop it with Ctrl+C afterward):

```powershell
node tests/integration/local-access.mjs --preview --sam-duplicates
node tests/integration/sam-duplicates-browser.mjs
node tests/integration/saved-scheduling-browser.mjs
node tests/integration/admin-ui-browser.mjs --built --canonical-redirect --sam-redirect
node tests/integration/admin-ui-browser.mjs --built --canonical-redirect
```

The preview uses disposable PostgreSQL/PostgREST and sanitized samples; it cannot repair production. No provider collection is needed to qualify saved duplicate evidence.

## 1. Production prestate and exact baseline — NOT EXECUTED as a release

Under the existing authorized operator process, capture the current locked Netlify deployment, actual Render deployment/commit/Free-plan/automatic-deploy state, and current definitions/grants for the queue, canonical/member functions, note/stage RPCs and affected tables. Retain current release recovery evidence; do not claim a complete database backup from these scoped exports.

Use an explicit bounded read-only transaction to refresh the three exact reviewed SAM rows, registry source, and relevant identity/relationship/history baseline. Do not select candidates by title alone. Recheck the office/solicitation/type/location/deadline evidence and the selected closed survivor; exclude the similarly titled forecasts and older awards.

The private baseline must retain `project_ref`, capture timestamp, complete lead rows, `procurement_sources`, `procurement_leads`, `procurement_contacts`, `procurement_lead_links`, `procurement_intake_items`, `procurement_intake_leads`, `procurement_request_leads`, `procurement_lead_notes`, `procurement_lead_note_edits`, `procurement_lead_stage_changes`, `procurement_versions` and `procurement_events`. Include note edits through their parent notes and both endpoints of lead links. Retain required FK parents and schema/trigger metadata when preparing a full exact-package rehearsal. Preserve PostgreSQL timestamp precision with JSON row snapshots. Keep all exports/UUIDs/notes privately in ignored output storage.

The existing private `cohort.json` records the planned survivor/alias IDs; verify them against the refreshed evidence rather than trusting a stale file. Stop for changed identities, multiple possible survivors, malformed redirects, missing histories, unsupported proof, non-New alias sales work, notes/stage history/follow-ups/estimates or conflicting ownership. Describe any sales-data conflict to the owner and obtain a decision; do not discard or invent precedence for it.

## 2. Prepare and qualify the exact repair package — NOT EXECUTED for production

Offline preparation accepts no credentials or apply mode. Supply the refreshed baseline and exact IDs, and choose a new output directory; it refuses to overwrite an existing package:

```powershell
New-Item -ItemType Directory -Force outputs/deployment/sam-solicitation-release | Out-Null
$cohort = Get-Content outputs/deployment/sam-solicitation-build/cohort.json -Raw | ConvertFrom-Json
node scripts/prepare-sam-duplicate-repair.mjs `
  --before outputs/deployment/sam-solicitation-build/baseline.json `
  --out outputs/deployment/sam-solicitation-release/reviewed-package `
  --original $cohort.originalId `
  --duplicates ($cohort.duplicateIds -join ',')
```

Review `manifest.json`, `receipt.json`, `baseline.json`, `repair.sql` and `release-migration.sql`. Verify hashes and exactly three lead records: the closed survivor and two aliases. No unrelated row, provider call or workflow continuation is allowed. Rehearse this exact SQL/package against a complete isolated copy of the scoped private baseline and current schema, including triggers, FK parents and actor references. Check rollback/interruption, replay and full readback; retain the receipt privately. Do not clear `native_rehearsal_required` merely because the sanitized fixture suite passed.

The migration package records version `20261106000100` in the existing ledger in the same transaction and reloads PostgREST. An existing/partial version or unexpected function definition requires inspection rather than blind replay. Do not use a broad schema push to apply unrelated pending migrations.

## 3. Compatible schema, frontend and worker — NOT EXECUTED

After explicit release approval:

1. Compare the qualified source/build and artifact hashes against the proposed commit. Commit/push only the approved changes, leaving the unrelated CLI cache modification out.
2. Apply **only** the reviewed package's `release-migration.sql` through the existing trusted production SQL transport. Capture transaction success/ledger readback and denied anonymous/private-read probes. No aliases are written by the migration.
3. Publish an allowed preview frontend through the existing release process. Verify exact assets, production endpoints, no private/local preview configuration, real signed-in saved views and report/Contracts behavior with Render requests blocked. Preserve the previous locked production deployment for recovery.
4. Deploy the qualified frontend/canonical readers and worker/import logic through the existing Netlify/Render process, retaining the production lock, Free plan, environment and existing private dispatch configuration. Readers must support the SAM policy **before any SAM redirects are written**. Record actual deployment identifiers and exact worker commit. Old workers/packages must not be allowed to write unguarded SAM results: inspect any pending unsent SAM packages and require current planner/package validation. Do not mass-resume or erase uncertain imports; use their existing reconciliation path.
5. Verify permissions, queue/detail/report consistency and execution health using read-only probes. Prove no automatic Render request is required for saved reads. A live collection/repair workflow test is a separate authorized scope, not a side effect of browsing.

No hosting upgrade, automatic deployment change, new background task or schedule mutation is part of this release.

## 4. Exact DeQueen production repair — NOT EXECUTED

Obtain approval for the **refreshed, exactly reviewed three-row cohort**, including current hashes and any resolved user-data conflicts. Capture the immediate pre-repair baseline again. If it changed, regenerate/rehearse/review a new package; do not edit generated SQL or bypass a guard.

Apply only that package's `repair.sql`, once, through the existing trusted SQL transport. The transaction locks the relevant lead/relationship/history tables, checks SAM registration and baselines, updates typed payload metadata, preserves all protected dedicated/user fields, and commits atomically. It does not delete rows, rewrite receipts, relink historical intake/request children, close arbitrary leads, collect data or trigger report backfills. A timeout/lost response requires exact readback to determine the result before retry; do not assume failure or resend blindly.

Expected readback:

- Three underlying rows still exist. The chosen original keeps its ID, external ID, Not interested status, exact reason, notes, ownership, follow-up and every other protected field.
- Two alias payloads point directly to that original under `sam-solicitation-v1`; no chain, cycle or cross-source target. All three notice observations remain evidenced.
- Scoped normal Open counts decrease by two; Closed retains one canonical row. Unrelated queue rows/counts remain unchanged. Existing alias links resolve to the closed survivor.
- Relationship/history children remain byte-for-byte equivalent to baseline. Source correction audit/version rows appear only as predicted by existing triggers. Exact replay adds no rows/events or timestamp changes.
- Per-run and cross-run reports collapse those identities using frozen outcomes/categories and existing precedence. Old fingerprints explicitly refresh; current member pages/counts agree and include the closed lead in all-stage drilldowns. No existing run receipt/member rows are rewritten or backfilled.
- Existing source/gather/import safeguards remain, with future confirmed same-solicitation observations reusing the canonical lead and preserving its sales state.

Retain a private before/after/verification receipt. Publish a tracked aggregate release record with actual deployments, migration hash, cohort counts, permissions, readback and limitations; do not include UUID lists, raw provider records or user notes.

## 5. Guarded rollback — NOT EXECUTED

Keep compatible readers available while aliases exist. Restoring code that does not recognize SAM aliases is not a complete rollback and could resurrect duplicate reads/writes. Pause only affected SAM execution through existing controls if needed while a correction is reviewed; do not reset leases or change global dispatch/hosting configuration as a shortcut.

For a qualified inverse, obtain fresh complete after-state, then prepare it offline using `samDuplicateRollback(manifest, after)` and `samDuplicateRepairSql(inverse)`. The helper requires exact forward payloads and unchanged protected sales/history/dependencies; it refuses intervening work. Rehearse that inverse SQL and review its hashes before separately authorizing production execution. An inverse restores only this repair's baseline payloads, preserves dedicated/user fields and retains correction history; it does not delete source audit rows. If new imports, links, notes or sales/source changes occurred, stop for a reviewed forward correction instead of restoring a stale snapshot.

Capture current function/grant definitions before restoring any previous compatible SQL. Do not loosen RLS, grant private tables, drop schema objects, erase raw captures, rewrite run receipts, or roll back unrelated user/source work. Record exactly which frontend/worker/data components were restored and which remain compatible.
