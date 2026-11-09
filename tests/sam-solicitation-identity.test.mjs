import test from 'node:test';
import assert from 'node:assert/strict';
import {planReviewedBatch,hash} from '../scripts/lib/reviewed-batch.mjs';
import {automaticSamReview} from '../scripts/lib/sam-automatic-import.mjs';
import {resolveSamIdentity,samSolicitation} from '../scripts/lib/sam-solicitation-identity.mjs';
import {samFixture,samId} from './helpers/sam-solicitation-fixture.mjs';
test('different notice IDs produce one deterministic lead, including reversed batches',()=>{
 const f=samFixture(),m=planReviewedBatch(f.snapshot,f.review,f.runs);
 assert.equal(m.records.length,1);assert.equal(m.records[0].external_id,f.notices[0].noticeId);assert.equal(m.decisions.length,3);assert.equal(new Set(m.decisions.map(d=>d.lead_id)).size,1);
 assert.equal(m.records[0].payload.sam_notice_evidence.record.noticeId,f.notices[2].noticeId);assert.equal(m.records[0].payload.sam_solicitation_identity.notice_ids.length,3);
 assert.deepEqual(planReviewedBatch(f.snapshot,{...f.review,decisions:[...f.review.decisions].reverse()},f.runs),m);
 const auto=automaticSamReview({request:{id:samId(10)},candidates:f.candidates,runs:f.runs,snapshot:f.snapshot});assert.equal(auto.exclusions.length,0);assert.equal(planReviewedBatch(f.snapshot,auto.review,f.runs).records.length,1);
});
test('all sales stages are candidates and protected, and older observations never replace latest evidence',()=>{
 for(const stage of ['new','not-interested','applied','hold']){
  const f=samFixture(),lead={id:samId(50),source_id:f.candidates[0].source_id,external_id:f.notices[2].noticeId,payload:f.candidates[2].payload,stage,stage_reason:'Preserved reason',notes:'Owner notes'};f.snapshot.procurement_leads=[lead];
  const before=structuredClone(lead),m=planReviewedBatch(f.snapshot,f.review,f.runs);assert.equal(m.records.length,1);assert.equal(m.records[0].id,lead.id);assert.equal(m.records[0].payload.sam_notice_evidence.record.noticeId,f.notices[2].noticeId);assert.deepEqual(lead,before);assert.equal(m.sam_identity_scope[0].leads[0].id,lead.id);
 }
});
test('ambiguous roots, different offices/solicitations, missing evidence and cycle/fact changes stay separate or require review',()=>{
 const f=samFixture(),a={id:samId(50),source_id:f.candidates[0].source_id,external_id:f.notices[0].noticeId,payload:f.candidates[0].payload},b={...a,id:samId(51),external_id:f.notices[1].noticeId,payload:f.candidates[1].payload};
 f.snapshot.procurement_leads=[a,b];assert.throws(()=>resolveSamIdentity(f.snapshot,f.candidates[2]),/reconciliation/);
 f.snapshot.procurement_leads=[a];
 const award=structuredClone(a);award.id=samId(60);award.external_id='award-notice';award.payload.sam_notice_evidence.record.award={number:'A-SEPARATE-AWARD'};f.snapshot.procurement_leads.push(award);assert.equal(resolveSamIdentity(f.snapshot,f.candidates[2]).target.id,a.id);
 for(const mutate of [n=>n.type='Sources Sought',n=>n.responseDeadLine='2028-01-01',n=>n.placeOfPerformance.zip='99999',n=>n.title='A different requirement']){
  const c=structuredClone(f.candidates[2]);mutate(c.payload.sam_notice_evidence.record);c.payload.title=c.payload.sam_notice_evidence.record.title;assert.throws(()=>resolveSamIdentity(f.snapshot,c),/review/);
 }
 const separate=structuredClone(f.candidates[2]);separate.payload.solicitation_id=separate.payload.sam_notice_evidence.record.solicitationNumber='A-DIFFERENT-SOLICITATION';assert.equal(resolveSamIdentity(f.snapshot,separate).target,undefined);
 separate.payload.sam_notice_evidence.record.fullParentPathCode='ANOTHER.OFFICE';assert.equal(resolveSamIdentity(f.snapshot,separate).target,undefined);
 const bad=structuredClone(f.candidates[2]);delete bad.payload.sam_notice_evidence.record.fullParentPathCode;assert.throws(()=>samSolicitation(bad.payload),/requires verified/);
 for(const placeholder of ['N/A','TBD','000']){bad.payload.sam_notice_evidence.record.fullParentPathCode='OFFICE';bad.payload.solicitation_id=bad.payload.sam_notice_evidence.record.solicitationNumber=placeholder;assert.throws(()=>samSolicitation(bad.payload),/requires verified/);}
 const conflict=structuredClone(f.candidates[0]);conflict.payload.sam_notice_evidence.record.description='Different same-date provider version';assert.throws(()=>resolveSamIdentity(f.snapshot,conflict),/equal-date/);
});
test('supported aliases reuse the root and invalid redirects fail closed; explicit target cannot bypass proof',()=>{
 const f=samFixture(),root={id:samId(50),source_id:f.candidates[0].source_id,external_id:f.notices[0].noticeId,payload:f.candidates[0].payload};
 const alias={...root,id:samId(51),external_id:f.notices[1].noticeId,payload:{...f.candidates[1].payload,canonical_redirect:{policy:'sam-solicitation-v1',lead_id:root.id}}};f.snapshot.procurement_leads=[root,alias];
 assert.equal(resolveSamIdentity(f.snapshot,f.candidates[2]).target.id,root.id);
 const rogue={...root,id:samId(52),external_id:'rogue',payload:{...root.payload,solicitation_id:'OTHER',sam_notice_evidence:{record:{...f.notices[0],solicitationNumber:'OTHER'}}}};f.snapshot.procurement_leads.push(rogue);
 const r=structuredClone(f.review);r.decisions[0].target={source_code:'sam',external_id:'rogue'};assert.throws(()=>planReviewedBatch(f.snapshot,r,f.runs),/Target conflicts/);
 alias.payload.canonical_redirect.lead_id=samId(99);assert.throws(()=>resolveSamIdentity(f.snapshot,f.candidates[2]),/reconciliation/);
 delete alias.payload.canonical_redirect.lead_id;assert.throws(()=>resolveSamIdentity(f.snapshot,f.candidates[2]),/reconciliation/);
 const invalid=structuredClone(f.candidates[2]);invalid.payload.title='Changed unverified title';const review=structuredClone(f.review);review.decisions[2].intake_hash=hash(invalid.payload);assert.throws(()=>samSolicitation(invalid.payload),/conflicts/);
});
test('an intake cannot fabricate a business match that is absent from its captured provider notice',()=>{
 const f=samFixture();f.snapshot=structuredClone(f.snapshot);
 const item=f.snapshot.procurement_intake_items[0];item.payload.sam_notice_evidence.record.fullParentPathCode='FABRICATED.OFFICE';
 const review=structuredClone(f.review);review.decisions[0].intake_hash=hash(item.payload);
 assert.throws(()=>planReviewedBatch(f.snapshot,review,f.runs),/payload conflicts with saved official evidence/);
});
