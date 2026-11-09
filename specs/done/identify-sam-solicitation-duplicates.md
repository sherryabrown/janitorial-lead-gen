# Identify repeated SAM notices as one solicitation

Planning date: November 5, 2026. Local build completed November 6 under the owner's subsequent `build-code` request. See [build verification](../../docs/reviews/2026-11-06-sam-solicitation-duplicates-build.md) and [release/repair preparation](../../docs/reviews/2026-11-06-sam-solicitation-duplicates-runbook.md). No commit/push, deployment, production migration, production repair or hosting change was performed. The deployed scheduling/read split and unrelated working-tree changes are preserved.

The handoff and production limits below remain the record of the approved scope. The move to `specs/done/` marks local implementation/validation and release preparation complete; the existing production DeQueen rows remain unchanged pending a separate release/repair request.

## Problem and confirmed evidence

The owner identified two Open rows and one Closed / Not interested row for **Janitorial Services, DeQueen Project Office** as the same procurement. Read-only inspection of the saved production records confirms:

| Posting date | Current sales stage | SAM solicitation | Issuing office code | Deadline |
| --- | --- | --- | --- | --- |
| October 7, 2026 | Not interested | W9127S27QA004 | 021.2100.USACE.SWD.SWL.W9127S | November 4, 2026, 11:00 AM Eastern |
| October 23, 2026 | New | W9127S27QA004 | Same | Same |
| November 4, 2026 | New | W9127S27QA004 | Same | Same |

All three have distinct SAM `noticeId` values, the same `Combined Synopsis/Solicitation` type, NAICS 561720 and Arkansas performance ZIP 71832. This supports one solicitation with multiple notice observations, rather than three independently actionable sales leads. It does not prove that the notice bodies are byte-identical or formally labeled amendments. Retain each observation and its provenance.

Other similarly titled records exist: USACE forecasts and USAspending awards with different or absent solicitation identifiers. They are outside this repair and must remain separate. Do not use the shared title to merge them.

Private identity/intake inspection is retained in ignored `outputs/deployment/scheduling-read-decoupling-release/dequeen-identity-inventory.json`. Do not commit raw notices, contact details, credentials, private UUID lists or complete production snapshots into this spec/fixtures.

## Objective and scope

Recognize supported repeated SAM opportunity notices as belonging to an existing solicitation, including one in a closed sales stage. The confirmed behavior is to prevent additional lead rows for proven repetitions and prepare reconciliation of the two existing Open aliases to the existing Closed lead. Preserve its ID, status, reason, notes, ownership, follow-up, estimates, edits and history. Preserve all original notices, captures, intake/request links and historical run classifications/outcomes. Prove the reconciliation in local fixtures; production records remain unchanged until a separate release/repair request.

This is a targeted SAM identity correction. No fuzzy matching service, AI classifier, new queue, duplicate-management screen, broad cross-source merging, new scheduler, notification, automatic reopening, expiry-driven closing or hosting change. Prefer existing payload metadata, import manifests/transactions and redirects. No new table is expected; if one becomes necessary, explain why existing structures are insufficient and use the `procurement_` prefix.

Open/Closed is currently a sales-stage classification. An expired deadline and the SAM `active` field are different concepts; do not change either queue membership or sale-stage rules as part of this fix.

## Build handoff and authorization boundary

When the owner invokes `build-code` for this file:

- Follow `AGENTS.md`, read this entire plan and inspect the then-current pertinent implementation before editing. Work through the three phases in order and preserve unrelated changes, including the deployed Supabase/Render responsibility split.
- Implement prevention, canonical reads/reporting, and the guarded, idempotent repair operation. The decisions to reuse a lead, preserve its sales state and retain the closed DeQueen record are resolved; do not ask those questions again.
- Gather/inspect provider notices before deciding identity, but do not create another actionable opportunity/Contracts row for a confirmed duplicate. Retain necessary source evidence/provenance using existing structures and idempotency rules.
- Keep similarly titled forecasts, awards, different solicitations and ambiguous matches separate. Preserve existing UI, permissions, navigation, execution/import safeguards and report semantics except the requested canonical identity correction.
- Prepare a private dry-run report for the exact DeQueen records. Read-only inspection may refresh that baseline using existing authorized access; it must not invoke source collection, resume work, apply a repair or alter production data. Missing production access must be reported as a specific release-preparation limit, not replaced with guessed data. Continue independent local implementation/testing.
- If either duplicate has conflicting user-entered sales information, describe the concrete conflict and ask how to retain it before resolving that conflict. Continue work that does not depend on the answer. Ask about any other necessary unrequested behavior change before implementing it.
- Complete the applicable app, workflow, SQL, native database and browser checks described below. Verify preserved status/history, concurrent imports, interrupted repair/replay, queue counts, old links and report-to-Contracts agreement. Saved reads remain independent of Render, and Render stays Free.
- **Do not commit or push, deploy, apply production migrations, or repair production records during the build.** Prepare the exact production release and DeQueen repair steps for separate approval. Do not change hosting settings or add keep-alive traffic.

The sections below describing deployment/repair are preparation requirements, not instructions to execute those production steps during `build-code`.

## Existing implementation inspected

- `scripts/lib/sam-intake.mjs`: notice payloads retain `solicitation_id`, `sam_notice_evidence.record`, issuing-office identifiers and the provider notice URL. Intake routing tracks exact notice identity and capture versions.
- `scripts/lib/hosted-sam.mjs`: observations are staged with capture-derived external IDs; repeated collection already has capture/provenance safeguards. Preserve those observation identities.
- `scripts/lib/sam-automatic-import.mjs`: groups notices by routed provider identity/external ID and validates through `planReviewedBatch`; different notice IDs are separate groups.
- `scripts/lib/reviewed-batch.mjs`: initial notice matching uses same-source exact external ID. A new notice ID can therefore create a new lead despite an identical solicitation number. Existing notice updates preserve business fields and reject older evidence replacing newer evidence; changing notice freshness behavior needs explicit qualification, not silent relaxation.
- `scripts/lib/hosted-import.mjs`: snapshots already include **all leads from candidate sources**, without excluding closed stages. This is an identity rule gap, not an Open-only search bug.
- `scripts/lib/intake-reconcile.mjs`, `batch-verification.mjs`, `native-sql-rehearsal.mjs`: protected import transactions, baseline/CAS guards, uncertainty recovery, provenance checks and native rehearsal/readback. Reuse them.
- `scripts/lib/county-solicitation-identity.mjs` and `county-duplicate-repair.mjs`: existing source-specific business identity and targeted same-source duplicate repair. They retain alias rows and FK children, protect user data and write audited redirects. Current policy is specifically `county-ionwave-solicitation-v1`; do not mislabel SAM as county evidence.
- `supabase/migrations/20261023000100_canonical_county_lead_reads.sql`, `src/lib/procurement.ts`, `scripts/lib/canonical-reporting.mjs`, and `supabase/migrations/20261104000200_saved_scheduling_reads.sql`: queue exclusion, old-link resolution and report identity reduction currently recognize only the county policy. SAM redirects must be supported consistently through additive migrations/helpers.
- Relevant regressions: `tests/admin-sam.test.mjs`, `hosted-sam.test.mjs`, `county-solicitation-identity.test.mjs`, `canonical-reporting` coverage, `tests/sam-upsert-sql.mjs`, `tests/saved-scheduling-reads.test.mjs`, `tests/helpers/saved-scheduling-db.mjs`, `src/lib/procurement.test.ts`, and `tests/integration/canonical-redirect-browser.mjs`.

## Owner decisions and persistence clarification

The owner answered both questions after reviewing the plan:

1. **Future notices approved:** “reuse the lead and preserve the status.” Confirmed repeated notices must not create another lead or reset the existing lead to New. The owner asked whether duplicates should be identified without persisting another opportunity; the distinction is clarified below.
2. **Existing three rows approved for planning:** retain the existing Closed record as canonical and retire the two Open aliases from normal queues while retaining their evidence/history. Preparation and diagnosis do not authorize applying a production repair.

“Attach” means associate the saved source observation/provenance with the existing lead through existing intake/request links. It does **not** mean persisting another actionable opportunity/Contracts row. Gather still has to receive and inspect the provider notice before it can establish that it repeats an existing solicitation. Retain only the source evidence/provenance required by the existing capture, verification and recovery rules; do not add a duplicate-lead table or a separate copy of the sales record. Exact replays continue to use existing idempotency rules rather than generating extra lead/history events. A notice can be new at SAM while belonging to a solicitation already represented by one lead.

Business identity and current facts remain separate: preserve the user's sales status and all protected user fields. The proposed identity correction does not authorize automatic changes to displayed deadlines/titles or reopening a closed lead. Existing supported evidence updates retain their current rules; new fact-update behavior still needs an explicit decision if implementation requires it. Implementation/deployment and the exact production repair remain separate from this planning approval.

If either Open alias contains user-entered sales information, the existing repair convention must stop and ask how to retain/conflict-resolve it. Do not invent a precedence rule that overwrites user work. Inspect those dependencies at implementation time; this planning inventory established identity and stages, not a complete protected-history baseline.

Any broader handling of changed deadlines/titles, opportunity-to-award transitions, reopened bidding, reused solicitation numbers or conflicting office identifiers is outside automatic coalescing until qualified. Keep current public fact-update rules and use existing review exclusions for ambiguous cases. The DeQueen case does not require changing public business facts.

## Phase 1 — Deterministic SAM solicitation identity and import guards

1. Add a small source-specific matcher, e.g. `scripts/lib/sam-solicitation-identity.mjs`, consumed by automatic SAM planning and the authoritative `planReviewedBatch` path. Do not rely solely on caller-supplied grouping or `d.target` to establish a relationship.
2. Separate **observation identity** (notice ID/capture/version) from **sales lead identity** (one supported solicitation). Keep the former unchanged. Derive the latter only from saved official SAM evidence: registered `sam` source, non-placeholder exact solicitation number, and exact full issuing-office code. Normalize case and surrounding whitespace conservatively; preserve punctuation and never strip guessed amendment/year suffixes. Require payload/evidence agreement.
3. For the initial automatic policy, qualify non-award solicitation-family observations with consistent office, solicitation, type and available performance/NAICS evidence, covering all three DeQueen postings. Missing keys, known placeholder identifiers, contradictory stable facts, materially separate procurement cycles, notice-stage transitions or uncertain relationships must produce the existing review/exclusion path. Do not treat an arbitrary time window, title resemblance, a matching deadline, office display name alone, or a common ZIP as proof. Same title with a different solicitation/office must remain separate. Do not infer the calendar/procurement cycle from title or fiscal-year-shaped substrings.
4. Consider every same-source canonical lead, including Closed and aliases resolving to it. If exactly one qualified canonical lead exists, target it. If several live canonical rows already claim that identity (as here), return an explicit reconciliation-required result until the exact repair is approved/applied. Do not choose by stage or silently merge them during an ordinary gather.
5. For a truly new solicitation represented by several notices in one batch, choose one deterministic anchor using qualified earliest posted evidence and a stable notice-ID tie-break, independent of candidate order. Every decision must target that one in-batch record. When a canonical lead already exists, preserve its ID and external ID instead of replacing it with a business-key hash or latest notice ID.
6. Retain all notice IDs/provenance using current captures, intake links and compact versioned identity metadata on the canonical payload if needed. Keep legacy singular `sam_notice_evidence.record` compatible. Older repeat observations must not replace newer canonical evidence; define a provenance-only treatment when the observation is already proven equivalent, otherwise retain the current older-evidence exclusion. Preserve raw receipts rather than synthesizing a merged provider notice.
7. Extend the existing bounded identity-scope baseline/CAS protection to this SAM rule. Under the existing import locks, recheck the whole relevant identity set so two requests carrying different notice IDs cannot each insert a new canonical lead. A concurrently inserted candidate or changed redirect must invalidate/replan before send. Reuse existing one-bounded-revalidation and outcome-unknown reconciliation rules; no blind retry or provider re-fetch after an uncertain import.
8. Preserve every sales field. Keep existing import outcome definitions: a new provenance link alone remains unchanged; an actual canonical evidence/identity metadata change is classified using the existing reducer. Frozen prior run outcomes must never be recomputed from the surviving lead's current stage/classification.

Indicative resolution, not sufficient validation on its own:

```text
validate saved official SAM observation
identify same-source exact office + solicitation candidates across all stages
resolve supported aliases; check stable-fact/type/cycle conflicts
0 candidates -> one deterministic in-batch canonical lead
1 candidate  -> reuse canonical ID; preserve sales state
>1 candidates or conflicting evidence -> reconciliation required; no new lead
```

## Phase 2 — Exact existing-duplicate reconciliation and canonical reads

1. Prepare a private dry-run report for the **three exact SAM rows only**. Refresh complete lead rows and scoped contacts, lead links, intake/request links, notes/edits, sales history, versions/events and relevant reporting references. Record hashes, source/identity evidence and the proposed closed survivor. Inventory similarly titled forecast/award rows as explicit exclusions, not repair candidates.
2. Reuse the existing audited duplicate-repair transaction/readback approach. Add a SAM-specific policy (e.g. `sam-solicitation-v1`), not a generic unqualified merge policy. Support the two aliases in one reviewed, idempotent operation, or explicitly demonstrate safe interruption/replay between bounded alias repairs. Do not overwrite the first alias's corrections when handling the second.
3. Preserve the closed lead's ID, external ID, stage, exact reason, notes and all protected user fields. Keep alias rows, original payload evidence and every FK child; do not delete records, transfer ownership, rewrite old sales events or relink immutable import receipts as a convenience. Add audited correction/redirect metadata and contributing notice IDs. Abort if the baseline or any protected dependency changed, an alias has sales work requiring a decision, a target differs, or a redirect is missing/cyclic/chained/cross-source.
4. Make redirect recognition an explicit small allowlist shared by the two supported policies. A tiny common helper with compatible county exports is acceptable; avoid a general identity registry/framework. Audit **all** existing hard-coded county-policy checks: import reconciliation, queue SQL, detail/edit/stage paths, JavaScript reporting and persisted Supabase member projections.
5. Introduce an additive migration extending queue exclusion and protected report/member resolution to the SAM policy. Do not rewrite already-applied county or November 4/5 read migrations. Only validated aliases disappear from ordinary Open/Closed lists and counts; unrelated expired/new rows retain current behavior. Old alias URLs must resolve to the canonical closed lead, and edits must target its sales identity through existing authorization.
6. Existing reports must reduce the aliased identities to the canonical lead with existing outcome precedence, category unions and historical flags. Keep original receipts/membership evidence intact. Include effective redirect mapping in fingerprints so an old summary/page token refreshes explicitly after repair. Confirm that report-to-Contracts returns the canonical lead even though it is Closed—the scoped report intentionally includes all sales stages. Saved reads must remain Supabase-only; no Render wake/finalization from viewing a corrected report.

## Phase 3 — Qualification and bounded rollout preparation

1. Add sanitized DeQueen-shaped fixtures with three notice IDs sharing the office/solicitation/type/location, one closed survivor, and two New aliases. Keep real user notes, private IDs and raw production responses out of tracked tests.
2. Pure/import tests: repeated same notice, different IDs for one solicitation, any candidate order, no existing canonical, existing Closed/Applied/Hold canonical, same title but different office/solicitation, absent/placeholder/conflicting identifiers, source mismatch, type/award transition, separate cycle, newer/older observations, conflicting equal-date evidence, prior processed aliases, uncertain writes and concurrent requests. Prove new unrelated solicitations are still inserted.
3. Actual SQL/native tests: preserve every protected field and relationship/history row; invalid-baseline rollback; crash before/after canonical update; replay with zero additional repair events; conflicting alias sales history stops; user permissions do not expand. Inspect repair audit effects against the current lead update triggers rather than asserting only final row counts.
4. Queue/detail/report tests: two aliases excluded from normal queues while one Closed row remains; counts/pages agree; old links resolve; canonical notes/reason survive; report-scoped Closed lead remains visible; cross-run duplicates count once; frozen category/outcome evidence and precedence survive; old tokens refresh after redirects; invalid targets fail closed. Run county redirect regressions to ensure its previous behavior is unchanged.
5. Run appropriate app, workflow, SQL import, native Postgres/PostgREST and existing redirect-browser gates; lint/build. Include a Render-blocked browser saved-read/Contracts-drilldown check. No workflow provider calls are necessary to prove the matching policy against saved captures.
6. Implementation delivers code, additive migration(s), focused tests and a private reviewed dry-run repair—not an automatic historical sweep. Production application/deployment and applying the exact repair require a separate release request. Deploy compatible readers/import logic before enabling the SAM aliases. Capture exact deployment/function prestate and repair baselines; apply only the reviewed three-row cohort; verify readback, counts and no unrelated changes. Keep Render Free.
7. Rollback must be qualified: preserve raw evidence and the private before/after baseline. A guarded inverse repair may remove only this repair's metadata when no subsequent sales/source work would be lost; otherwise stop for a reviewed correction. Do not assume an old reader understands new SAM redirects, blindly restore payloads, delete aliases or undo user activity. Do not label code-only rollback as a complete data rollback.

## Build deliverables and completion record

The build must produce:

1. The minimum implementation and additive migration(s) for future prevention, canonical queue/detail/report reads and guarded repair; no new product workflow or unrelated cleanup.
2. A locally exercised dry-run/repair operation with explicit identities, baseline guards, idempotency and verified rollback/replay behavior. Retain the private DeQueen dry-run report with evidence hashes, proposed survivor/aliases, protected dependency checks, exclusions and any unresolved sales-data conflict. Do not commit the private baseline or apply it to production.
3. A dated tracked verification review, following `docs/reviews/` conventions, with changed responsibilities/files, approved behavior, deviations from this plan, exact test commands/results, and any failed, blocked, skipped or isolated-only checks. Do not claim production repair or production acceptance from fixture tests. List the remaining human checks and whether each behavior was covered automatically.
4. A concrete release/repair runbook for separate approval: exact migration/reader/importer order and commands; production prestate/recovery capture; refreshed read-only DeQueen baseline and stop conditions; bounded repair command; expected row, queue, history and report changes; permission probes; final readback; guarded rollback and its limits. Clearly mark every production step **not executed** by this build. No broad duplicate sweep is authorized.

Follow the `build-code` skill's completion workflow: after the authorized local implementation and required validation succeed, verify the destination does not exist and move this plan to `specs/done/` without overwriting another plan. Moving the plan marks the **local build and release preparation** complete; it does not imply deployment or repair. Record production migration/deployment/repair as awaiting separate approval in the verification review. If the build fails or essential implementation/validation remains blocked, retain the plan in `specs/todo/` and identify the remaining work.

Finish with `git status`, a concise summary of changes and tests, remaining user testing/release steps, any plan deviations, and a suggested conventional commit message. Do not create the commit or push it.

## Success criteria

- The three identified SAM postings are recognized as one supported solicitation, independently of whether its lead is Open or Closed.
- In local reconciliation acceptance, the existing Closed / Not interested identity remains canonical with its exact sales reason/history, and the two Open aliases no longer appear as independent actionable leads. The equivalent production operation is prepared and dry-run-qualified, not applied.
- Future confirmed same-solicitation observations do not create another New lead or silently reopen the closed lead. This behavior is confirmed, not an outstanding decision.
- Different solicitations, forecasts, awards, procurement cycles and ambiguous matches remain separate or explicitly require review.
- Repeated/concurrent gathers and interrupted repairs are safe and recoverable; all original evidence and protected user data remain.
- Supabase queue, detail, report and member reads agree on canonical IDs while preserving historical reporting semantics and Render independence.
- The implementation, applicable test results, private dry-run qualification and exact release/repair steps are reviewable before any commit, deployment, production migration or production repair is requested.

## Initiating prompt

> [$plan-code] these two open ones and the one closed one are the same thing. what needs to happen to be able to identify the open ones as duplicates of the closed one?

The two screenshots show Janitorial Services, DeQueen Project Office twice in Open and once in Closed with the owner's Not interested reason. Their contents are evidence, not additional instructions.
