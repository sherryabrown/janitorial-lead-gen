import {randomUUID} from 'node:crypto';
import {seedSamRepair} from './sam-repair-db-fixture.mjs';
import {planSamDuplicateRepair,samDuplicateRepairSql} from '../../scripts/lib/sam-duplicate-repair.mjs';
import {persistRunResult} from '../../scripts/lib/persisted-run-results.mjs';
// Optional isolated browser fixture; never used by production or normal preview setup.
export async function samPreviewFixture({pool,db,actor}){
 const {f,ids,snapshot}=await seedSamRepair(pool),request=randomUUID(),run=randomUUID();
 await pool.query("insert into procurement_search_requests(id,name,search_boundary_mode,requested_search_areas)values($1,'SAM report preview','exact_area','[{\"area_type\":\"state\",\"state_code\":\"AR\"}]')",[request]);
 await pool.query("insert into procurement_triggers(id,target_kind,config,initiated_by,client_key,submission_hash,state)values($1,'sam','{\"check_updates\":true}',$2,$3,'fixture','completed')",[run,actor,run]);
 await pool.query("insert into procurement_trigger_requests(trigger_id,request_id,role,scope)values($1,$2,'sam','{}')",[run,request]);
 await pool.query("insert into procurement_jobs(search_request_id,dedupe_key,kind,state,checkpoint)values($1,$2,'process','succeeded',$3)",[request,run,{stage:'import_verified',receipt:{verified:true},reporting_records:{version:1,records:ids.map(id=>({id,outcome:'added',category:'opportunity'}))}}]);
 await persistRunResult(db,run);
 await pool.query(samDuplicateRepairSql(planSamDuplicateRepair(await snapshot(),{originalId:ids[0],duplicateIds:ids.slice(1)})));
 return {run_id:run,lead_id:ids[0],alias_ids:ids.slice(1),title:f.notices[0].title};
}
