import {samIntakeRows} from '../../scripts/lib/sam-intake.mjs';
import {collectRuns,hash} from '../../scripts/lib/reviewed-batch.mjs';
export const samId=n=>`70000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
export function samFixture(){
 const notices=[1,2,3].map(n=>({noticeId:String(n).padStart(32,'0'),solicitationNumber:'FIXTURE-27-Q-004',fullParentPathCode:'021.FIXTURE.OFFICE',title:'Janitorial services — sample project office',type:'Combined Synopsis/Solicitation',postedDate:`2026-10-${String(n*7).padStart(2,'0')}`,responseDeadLine:'2027-01-01T11:00:00-05:00',naicsCode:'561720',uiLink:`https://sam.gov/opp/${String(n).padStart(32,'0')}/view`,fullParentPathName:'Fixture contracting office',placeOfPerformance:{state:{code:'AR'},zip:'71832'}}));
 const runs=[{run_id:samId(20),collector:'sam-search',kind:'opportunities',upstream_status:200,captured:true,filters:{limit:100,offset:0},query_url:'https://api.sam.gov/opportunities/v2/search?fixture=true',response:{totalRecords:3,opportunitiesData:notices}}];
 const sources=['sam','sam-awards','usaspending'].map((code,n)=>({id:samId(1+n),code})),source=code=>sources.find(s=>s.code===code).id;
 const candidates=samIntakeRows(collectRuns(runs,[runs[0].run_id]),source).map((i,n)=>({...i,id:samId(30+n),updated_at:'2026-10-22T00:00:00Z'}));
 const snapshot={project_ref:'zreplhkoxswtzxlchtjf',captured_at:'2026-10-22T00:00:00Z',procurement_sources:sources,procurement_leads:[],procurement_intake_items:candidates,procurement_intake_leads:[],procurement_request_leads:[],procurement_search_requests:[{id:samId(10)}]};
 const review={version:1,batch:'sam-solicitation-fixture',project_ref:snapshot.project_ref,request_id:samId(10),work_state:'AR',scope:'Fixture Arkansas janitorial',limitations:'Sanitized fixture only',reviewed_by:'fixture',run_ids:[runs[0].run_id],decisions:candidates.map(i=>({intake_id:i.id,intake_hash:hash(i.payload),action:'process',approve_new:true,new_bid_type:'opportunity',reason:'Saved official fixture evidence',request_match_reason:'Fixture Arkansas work'}))};
 return {snapshot,candidates,runs,review,notices};
}
