import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {samFixture} from './sam-solicitation-fixture.mjs';
import {planSamDuplicateRepair,samDuplicateRepairSql,verifySamDuplicateRepair,samDuplicateRollback} from '../../scripts/lib/sam-duplicate-repair.mjs';
import {planReviewedBatch} from '../../scripts/lib/reviewed-batch.mjs';
import {reconciliationSql} from '../../scripts/lib/intake-reconcile.mjs';
import {persistRunResult} from '../../scripts/lib/persisted-run-results.mjs';
export async function verifySamSolicitationDatabase({pool,db,api,actor,userToken}){
 assert.equal(pool.options.host,'127.0.0.1');
 const f=samFixture(),source=(await pool.query("select id from procurement_sources where code='sam'")).rows[0].id,ids=[randomUUID(),randomUUID(),randomUUID()],run=randomUUID(),request=randomUUID();
 for(const i of f.candidates)i.source_id=source;
 for(let n=0;n<3;n++)await pool.query('insert into procurement_leads(id,source_id,external_id,payload,stage,stage_reason,notes)values($1,$2,$3,$4,$5,$6,$7)',[ids[n],source,f.notices[n].noticeId,f.candidates[n].payload,n?'new':'not-interested',n?null:'Keep the closed reason',n?null:'Keep the owner note']);
 await pool.query("insert into procurement_search_requests(id,name,search_boundary_mode,requested_search_areas)values($1,'SAM identity native','exact_area','[{\"area_type\":\"state\",\"state_code\":\"AR\"}]')",[request]);
 await pool.query("insert into procurement_triggers(id,target_kind,config,initiated_by,client_key,submission_hash,state)values($1,'sam','{\"check_updates\":true}',$2,$3,'fixture','completed')",[run,actor,run]);
 await pool.query("insert into procurement_trigger_requests(trigger_id,request_id,role,scope)values($1,$2,'sam','{}')",[run,request]);
 await pool.query("insert into procurement_jobs(search_request_id,dedupe_key,kind,state,checkpoint)values($1,$2,'process','succeeded',$3)",[request,run,{stage:'import_verified',receipt:{verified:true},reporting_records:{version:1,records:ids.map((id,n)=>({id,outcome:n?'added':'updated',category:n===2?'historical_opportunity':'forecast'}))}}]);
 await persistRunResult(db,run);
 const report=async(filters={})=>{const r=await api('rpc/procurement_scheduling_read',userToken,{p_read:'analytics',p_filters:{run,period:'all',...filters}});assert.equal(r.status,200,JSON.stringify(r.body));return r.body;};
 const beforeReport=await report();assert.equal(beforeReport.summary.unique_leads.value,3);
 const tables=['procurement_sources','procurement_leads','procurement_contacts','procurement_lead_links','procurement_intake_items','procurement_intake_leads','procurement_request_leads','procurement_lead_notes','procurement_lead_note_edits','procurement_lead_stage_changes','procurement_versions','procurement_events','procurement_search_requests'];
 const snapshot=async()=>{const data={project_ref:f.snapshot.project_ref,captured_at:'2026-10-22T00:00:00Z'};for(const table of tables)data[table]=(await pool.query('select to_jsonb(t) row from '+table+' t order by id')).rows.map(r=>r.row);return data;};
 const before=await snapshot(),m=planSamDuplicateRepair(before,{originalId:ids[0],duplicateIds:ids.slice(1)}),sql=samDuplicateRepairSql(m);
 await assert.rejects(pool.query(sql.replace('-- AFTER_CANONICAL_UPSERT: offline fault-injection point.',()=>"do $$begin raise exception 'SAM repair fault';end$$;")),/repair fault/);await pool.query('rollback');assert.deepEqual(await snapshot(),before);
 await pool.query(sql);const after=await snapshot();assert.equal(verifySamDuplicateRepair(before,after,m).verified,true);await pool.query(sql);assert.deepEqual(await snapshot(),after);
 const merged=await report();assert.equal(merged.summary.unique_leads.value,1);assert.equal(merged.summary.outcomes.added.value,1);assert.equal(merged.summary.historical_opportunities.value,1);
 const members=await api('rpc/procurement_scheduling_read',userToken,{p_read:'metric_members',p_filters:{run,period:'all',member_metric:'unique_leads',snapshot:merged.snapshot,as_of:merged.as_of,expected:1}});assert.equal(members.status,200);assert.deepEqual(members.body.items,[{id:ids[0]}]);
 assert.ok((await api('rpc/procurement_scheduling_read',userToken,{p_read:'metric_members',p_filters:{run,period:'all',member_metric:'unique_leads',snapshot:beforeReport.snapshot,as_of:beforeReport.as_of,expected:3}})).body.unavailable);
 const queue=await api('rpc/procurement_queue_page',userToken,{p_filters:{status:'closed',query:f.notices[0].title},p_limit:50,p_offset:0});assert.equal(queue.status,200);assert.equal(queue.body.total,1);assert.equal(queue.body.rows[0].stage,'not-interested');
 assert.equal((await api('rpc/procurement_canonical_lead_id',undefined,{p_id:ids[0]})).status,401);
 await pool.query(samDuplicateRepairSql(samDuplicateRollback(m,after)));for(const lead of before.procurement_leads.filter(l=>ids.includes(l.id)))assert.deepEqual((await snapshot()).procurement_leads.find(l=>l.id===lead.id).payload,lead.payload);
 await pool.query(samDuplicateRepairSql(planSamDuplicateRepair(await snapshot(),{originalId:ids[0],duplicateIds:ids.slice(1)})));
 const note=await api('rpc/create_lead_note',userToken,{p_lead_id:ids[1],p_body:'Explicit native canonical note'});assert.equal(note.status,200);assert.equal(note.body.lead_id,ids[0]);
 // Two imports with different notice IDs plan against the same empty identity set.
 // Real independent PostgreSQL connections must serialize and reject one stale baseline.
 const race=samFixture();race.snapshot.procurement_sources=before.procurement_sources;race.snapshot.procurement_search_requests=[{id:request}];race.review.request_id=request;
 for(const [n,i]of race.candidates.entries()){
  i.id=randomUUID();i.source_id=source;i.external_id=i.payload.sam_notice_evidence.record.noticeId=String(n+11).padStart(32,'0');i.payload.solicitation_id=i.payload.sam_notice_evidence.record.solicitationNumber='RACE-FIXTURE-27';i.payload.source_url=`https://sam.gov/opp/${i.external_id}/view`;
  race.runs[0].response.opportunitiesData[n]=i.payload.sam_notice_evidence.record;
  await pool.query('insert into procurement_intake_items(id,source_id,external_id,status,review_reason,payload)values($1,$2,$3,$4,$5,$6)',[i.id,i.source_id,i.external_id,i.status,i.review_reason,i.payload]);
 }
 race.snapshot.procurement_leads=(await snapshot()).procurement_leads;race.snapshot.procurement_intake_items=(await snapshot()).procurement_intake_items;
 const {hash}=await import('../../scripts/lib/reviewed-batch.mjs');
 const make=(n,snapshot=race.snapshot)=>planReviewedBatch(snapshot,{...race.review,batch:'native-sam-race-'+n,decisions:[{...race.review.decisions[n],intake_id:race.candidates[n].id,intake_hash:hash(race.candidates[n].payload)}]},race.runs);
 const plans=[make(0),make(1)],clients=new pg.Pool({...pool.options,max:2});
 try{
  const send=async plan=>{const c=await clients.connect();try{await c.query(reconciliationSql(plan));}finally{await c.query('rollback');c.release();}};
  const results=await Promise.allSettled(plans.map(send));assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.filter(r=>r.status==='rejected').length,1);
  const fresh={...race.snapshot,procurement_leads:(await snapshot()).procurement_leads,procurement_intake_items:(await snapshot()).procurement_intake_items};
  const loser=plans.findIndex(p=>!fresh.procurement_leads.some(l=>l.id===p.records[0].id));await send(make(loser,fresh));
  assert.equal((await pool.query("select count(*) n from procurement_leads where payload->>'solicitation_id'='RACE-FIXTURE-27'")).rows[0].n,'1');
 }finally{await clients.end();}
 return {native_repair:true,rollback:true,replay:true,closed_preserved:true,protected_history:true,canonical_notes:true,report_member_agreement:true,stale_anchor:true,concurrent_imports:true,production_contacted:false};
}
