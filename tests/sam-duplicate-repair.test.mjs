import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {adminDatabase} from './helpers/admin-trigger-db.mjs';
import {samFixture,samId} from './helpers/sam-solicitation-fixture.mjs';
import {planSamDuplicateRepair,samDuplicateRepairSql,verifySamDuplicateRepair,samDuplicateRollback} from '../scripts/lib/sam-duplicate-repair.mjs';
import {planReviewedBatch} from '../scripts/lib/reviewed-batch.mjs';
import {reconciliationSql} from '../scripts/lib/intake-reconcile.mjs';
import {seedSamRepair} from './helpers/sam-repair-db-fixture.mjs';
test('three-row SAM repair preserves sales/FKs/history, atomically rolls back, replays and restores only guarded payloads',async()=>{
 const db=await adminDatabase();try{
 const {ids,actor,snapshot}=await seedSamRepair(db),before=await snapshot(),m=planSamDuplicateRepair(before,{originalId:ids[0],duplicateIds:ids.slice(1)}),sql=samDuplicateRepairSql(m);
 await assert.rejects(db.exec(sql.replace('-- AFTER_CANONICAL_UPSERT: offline fault-injection point.',()=>"do $$begin raise exception 'repair interrupted';end$$;")),/interrupted/);await db.exec('rollback');assert.deepEqual(await snapshot(),before);
 await db.exec(sql);const after=await snapshot();assert.equal(verifySamDuplicateRepair(before,after,m).verified,true);assert.equal(after.procurement_leads.length,3);assert.equal(after.procurement_leads[0].stage,'not-interested');assert.equal(after.procurement_leads[0].stage_reason,'Preserve original reason');
 await db.exec(sql);assert.deepEqual(await snapshot(),after);assert.equal(planSamDuplicateRepair(after,{originalId:ids[0],duplicateIds:ids.slice(1)}).summary.already_repaired,true);
 const rollback=samDuplicateRollback(m,after);await db.exec(samDuplicateRepairSql(rollback));const restored=await snapshot();for(const lead of before.procurement_leads)assert.deepEqual(restored.procurement_leads.find(l=>l.id===lead.id).payload,lead.payload);assert.deepEqual(restored.procurement_lead_notes,before.procurement_lead_notes);await db.exec(samDuplicateRepairSql(rollback));assert.deepEqual(await snapshot(),restored,'Guarded rollback also replays without additional events');
 // SQL baseline guards notice concurrent sales/history edits, including a new note.
 await db.query("insert into procurement_lead_notes(lead_id,body,created_by)values($1,'New conflicting owner note',$2)",[ids[1],actor]);await assert.rejects(db.exec(sql),/dependency changed/);await db.exec('rollback');assert.throws(()=>planSamDuplicateRepair({...before,procurement_leads:before.procurement_leads.map(l=>l.id===ids[1]?{...l,stage:'applied'}:l)},{originalId:ids[0],duplicateIds:ids.slice(1)}),/user sales data/);
 }finally{await db.close();}
});
test('queue, old identities and explicit sales mutations use the same canonical SAM lead',async()=>{
 const db=await adminDatabase();try{
 const {ids,actor,snapshot}=await seedSamRepair(db);
 await db.exec("create or replace function auth.uid()returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$");
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor]);await db.exec(readFileSync('supabase/migrations/20261106000100_sam_solicitation_canonical_reads.sql','utf8'));
 const queue=async status=>(await db.query('select procurement_queue_page($1) q',[{status}])).rows[0].q;
 assert.equal((await queue('open')).total,2);assert.equal((await queue('closed')).total,1);
 const before=await snapshot(),m=planSamDuplicateRepair(before,{originalId:ids[0],duplicateIds:ids.slice(1)});await db.exec(samDuplicateRepairSql(m));
 assert.equal((await queue('open')).total,0);assert.equal((await queue('closed')).total,1);
 assert.equal((await db.query('select procurement_canonical_lead_id($1) id',[ids[2]])).rows[0].id,ids[0]);
 await db.query("select update_procurement_lead_stage($1,'hold',null,null)",[ids[1]]);assert.equal((await db.query('select stage from procurement_leads where id=$1',[ids[0]])).rows[0].stage,'hold');assert.equal((await db.query('select stage from procurement_leads where id=$1',[ids[1]])).rows[0].stage,'new');
 await db.query("select create_lead_note($1,'A new explicit note')",[ids[2]]);assert.equal((await db.query("select lead_id from procurement_lead_notes where body='A new explicit note'")).rows[0].lead_id,ids[0]);
 await assert.rejects(()=>db.query("select bulk_update_procurement_lead_stage($1,'hold',null,null)",[[ids[0],ids[0]]]),/Duplicate/);
 await db.query("update procurement_leads set payload=jsonb_set(payload,'{canonical_redirect,lead_id}',to_jsonb($1::text)) where id=$2",[samId(99),ids[1]]);await assert.rejects(()=>queue('open'),/reconciliation/);
 }finally{await db.close();}
});
test('SAM identity scope rejects a competing insertion before the serialized import',async()=>{
 const db=await adminDatabase();try{
 const f=samFixture();for(const s of f.snapshot.procurement_sources)await db.query("insert into procurement_sources(id,code,name,url,business_category)values($1,$2,'Fixture','https://sam.gov','other_public')",[s.id,s.code]);
 await db.query("insert into procurement_search_requests(id,name,search_boundary_mode,requested_search_areas)values($1,'Fixture','exact_area','[{\"area_type\":\"state\",\"state_code\":\"AR\"}]')",[samId(10)]);
 for(const i of f.candidates)await db.query('insert into procurement_intake_items(id,source_id,external_id,status,payload,updated_at,review_reason)values($1,$2,$3,$4,$5,$6,$7)',[i.id,i.source_id,i.external_id,i.status,i.payload,i.updated_at,i.review_reason]);
 f.snapshot.procurement_intake_items=(await db.query('select * from procurement_intake_items')).rows;
 const m=planReviewedBatch(f.snapshot,f.review,f.runs);
 await db.query('insert into procurement_leads(id,source_id,external_id,payload)values($1,$2,$3,$4)',[samId(98),samId(1),f.notices[2].noticeId,f.candidates[2].payload]);
 await assert.rejects(db.exec(reconciliationSql(m)),/Solicitation identity baseline changed/);await db.exec('rollback');assert.equal((await db.query('select count(*) n from procurement_leads')).rows[0].n,1);
 }finally{await db.close();}
});
