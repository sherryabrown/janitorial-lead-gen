import test from 'node:test';
import assert from 'node:assert/strict';
import { supportingCapture } from '../scripts/lib/supporting-capture.mjs';
import { sha } from '../scripts/lib/hosted-store.mjs';
import { makeInterpretationPacket,validateInterpretation } from '../scripts/lib/known-source-workflow.mjs';
import { verifyEvidenceSpans,cacheReviewedFacts,evaluateFacts,extractionKey } from '../scripts/lib/hosted-interpretation.mjs';
import { context,result } from './helpers/known-workflow.mjs';
import { intakeBefore } from './helpers/known-workflow.mjs';
import { planInterpretationIntake } from '../scripts/lib/interpretation-intake.mjs';
import { validateFindingBounds,hostedWorkflow } from '../scripts/lib/hosted-workflow.mjs';
import {continueBonfireDetails} from '../scripts/lib/bonfire-detail-continuation.mjs';

function fixture(fetcher=async()=>new Response('{"award_date":"2026-10-03"}',{headers:{'Content-Type':'application/json'}})) {
  const ctx=context();
  Object.assign(ctx.capability,{availability:'active',method:'browser',verified_at:'2026-01-01',verified_until:'2099-01-01',verification_evidence:{official:true},
    method_spec:{version:1,runner_id:'public-fetch',check_when:'each_request',urls:['https://example.gov/bids'],allowed_hosts:['example.gov'],
      max_bytes:2000000,max_pages:1,terminal_instruction:'Single listing',check_instructions:'Read listing'}});
  const packet=makeInterpretationPacket(ctx),saved=new Map();
  const artifacts={async put(value){const bytes=Buffer.isBuffer(value)?value:Buffer.from(JSON.stringify(value));const path=`artifacts/${sha(bytes)}`;saved.set(path,bytes);return path;},
    async get(path){if(!saved.has(path))throw new Error('Missing artifact');return saved.get(path);}};
  const service=supportingCapture({artifacts,serverKey:()=> 'private-test-key',fetcher});
  return {ctx,packet,saved,artifacts,service};
}

function bonfireFixture(fetcher) {
  const f=fixture(fetcher);
  const body=Buffer.from(JSON.stringify({success:1,payload:{projects:Object.fromEntries([101,102].map(id=>[id,
    {ProjectID:String(id),ProjectName:`Park management ${id}`,DateClose:'2026-11-13 10:30:00'}]))}}));
  f.ctx.capability.method_spec={...f.ctx.capability.method_spec,response_format:'bonfire-projects-v1',max_records:100,
    allowed_hosts:['town.bonfirehub.com'],urls:['https://town.bonfirehub.com/PublicPortal/getOpenPublicOpportunitiesSectionData']};
  Object.assign(f.ctx.captures[0],{content_base64:body.toString('base64'),content_sha256:sha(body),content_type:'application/json'});
  f.ctx.runs[0].detail.content_sha256=sha(body);f.packet=makeInterpretationPacket(f.ctx);
  return f;
}

test('Bonfire continuation saves listing-derived details/documents across leases and verifies reusable parent provenance',async()=>{
  const calls=[];
  const f=bonfireFixture(async url=>{calls.push(url);return new Response(url.endsWith('.pdf')?'%PDF- official scope':
    '<html><title>Park management</title><a href="/docs/scope.pdf">Scope</a><a href="https://foreign.gov/bad.pdf">Bad</a><a href="/docs/private.pdf?token=secret">Private</a></html>',
    {headers:{'Content-Type':url.endsWith('.pdf')?'application/pdf':'text/html'}});});
  let checkpoint={},writes=[],returned;
  const step=async()=>{
    // Simulate durable checkpoint read on a new worker lease.
    checkpoint=JSON.parse(JSON.stringify(checkpoint));
    returned=await continueBonfireDetails({context:f.ctx,packet:f.packet,supporting:f.service,checkpoint,
      save:async state=>{writes.push(state);},actor:'worker'});
  };
  for(let n=0;n<10&&!returned;n++)await step();
  assert.equal(returned,true);assert.equal(calls.length,4);
  assert.deepEqual(calls,['https://town.bonfirehub.com/opportunities/101','https://town.bonfirehub.com/docs/scope.pdf',
    'https://town.bonfirehub.com/opportunities/102','https://town.bonfirehub.com/docs/scope.pdf']);
  assert.equal(writes[0],'running');assert.deepEqual(checkpoint.bonfire_access_holds,[]);
  const progress=checkpoint.bonfire_details[f.packet.task_id];assert.equal(progress.complete,true);
  assert.equal(progress.projects[0].documents.length,1);
  const doc=progress.projects[0].documents[0].evidence;
  assert.match((await f.service.load(f.ctx,f.packet,doc)).toString(),/official scope/);
  const portable=await f.service.portable(f.ctx,f.packet,doc);
  const later={...f.packet,request_id:'second-request',task_id:'second-task',packet_hash:'b'.repeat(64)};
  const reused=await f.service.rebind(f.ctx,later,portable);
  assert.deepEqual(await f.service.load(f.ctx,later,reused),await f.service.load(f.ctx,f.packet,doc));
  assert.equal(reused.retrieved_at,doc.retrieved_at);assert.equal(calls.length,4);
  await step();assert.equal(calls.length,4);
  await assert.rejects(f.service.capture(f.ctx,f.packet,{packet_hash:f.packet.packet_hash,url:'https://town.bonfirehub.com/docs/unlinked.pdf',
    parent_evidence:progress.projects[0].evidence},'worker'),/linked by a verified/);
  assert.equal(calls.length,4);
});

test('Bonfire challenge and uncertain fetch stop this source across ticks and new requests without losing the listing',async()=>{
  for(const failure of ['challenge','network']) {
    let calls=0;
    const f=bonfireFixture(async()=>{calls++;if(failure==='network')throw Error('network');
      return new Response('<html><title>Just a moment</title>Performing security verification</html>',{headers:{'Content-Type':'text/html'}});});
    const checkpoint={};
    const args={context:f.ctx,packet:f.packet,supporting:f.service,checkpoint,save:async()=>{},actor:'worker'};
    assert.equal(await continueBonfireDetails(args),false);
    assert.equal(await continueBonfireDetails(args),true);
    assert.equal(calls,1);assert.equal(checkpoint.bonfire_access_holds.length,1);
    assert.equal(checkpoint.bonfire_details[f.packet.task_id].projects[1].state,'pending');
    const second={};
    await continueBonfireDetails({...args,packet:{...f.packet,request_id:'second'},checkpoint:second,priorHold:async()=>true});
    assert.equal(calls,1);assert.equal(second.bonfire_details[f.packet.task_id].complete,true);
    assert.match(f.packet.pages[0].review,/Park management/);
  }
});

test('Bonfire lost receipt blocks replay; pause before fetch is safely resumable and listing changes are rejected',async()=>{
  let calls=0;
  const f=bonfireFixture(async()=>{calls++;return new Response('details',{headers:{'Content-Type':'text/plain'}});});
  const checkpoint={};
  const args={context:f.ctx,packet:f.packet,supporting:f.service,checkpoint,save:async()=>{},actor:'worker'};
  // Simulate process death after the persisted intent, before a final result checkpoint.
  await assert.rejects(continueBonfireDetails({...args,save:async state=>{if(state==='running')throw Error('lost lease');}}),/lost lease/);
  assert.equal(await continueBonfireDetails(args),true);assert.equal(calls,0);
  const paused=supportingCapture({artifacts:f.artifacts,serverKey:'private-test-key',fetcher:async()=>{calls++;throw Error('no send');},
    beforeFetch:async()=>{const e=Error('paused');e.code='schedule_paused';throw e;}});
  const clean={};
  await assert.rejects(continueBonfireDetails({...args,checkpoint:clean,supporting:paused}),e=>e.code==='schedule_paused');
  assert.deepEqual(clean.bonfire_access_holds,[]);assert.equal(clean.bonfire_details[f.packet.task_id].projects[0].state,'pending');
  assert.equal(calls,0);
  await assert.rejects(continueBonfireDetails({...args,packet:{...f.packet,packet_hash:'changed'}}),/listing or method changed/);
});

test('Bonfire supporting capture accepts current saved projects, rejects historical and client-forged destinations before fetching',async()=>{
  let fetches=0;
  const f=fixture(async()=>{fetches++;return new Response('<html><title>Just a moment</title>Performing security verification</html>',{headers:{'Content-Type':'text/html'}});});
  const body=Buffer.from(JSON.stringify({success:1,payload:{projects:{249097:{ProjectID:'249097',ProjectName:'Park Management',DateClose:'2026-11-13 10:30:00'}}}}));
  f.ctx.capability.method_spec={...f.ctx.capability.method_spec,response_format:'bonfire-projects-v1',max_records:100,
    allowed_hosts:['town.bonfirehub.com'],urls:['https://town.bonfirehub.com/PublicPortal/getOpenPublicOpportunitiesSectionData']};
  Object.assign(f.ctx.captures[0],{content_base64:body.toString('base64'),content_sha256:sha(body),content_type:'application/json'});
  f.ctx.runs[0].detail.content_sha256=sha(body);
  f.packet=makeInterpretationPacket(f.ctx);
  for(const url of ['https://town.bonfirehub.com/opportunities/169158','https://town.bonfirehub.com/opportunities/258049'])
    await assert.rejects(f.service.capture(f.ctx,f.packet,{packet_hash:f.packet.packet_hash,url},'reviewer'),/hash-verified saved listing/);
  assert.equal(fetches,0);
  const current=f.packet.project_links[0].url;
  const outcome=await f.service.capture(f.ctx,f.packet,{packet_hash:f.packet.packet_hash,url:current},'reviewer');
  assert.notEqual(outcome.state,'captured');
  assert.equal(outcome.lead_coverage,false);
  assert.equal(fetches,1);
  const allowed=supportingCapture({artifacts:f.artifacts,serverKey:'private-test-key',
    fetcher:async()=>new Response('<html><title>Park Management</title><main>Current official project details</main></html>',{headers:{'Content-Type':'text/html'}})});
  const captured=await allowed.capture(f.ctx,f.packet,{packet_hash:f.packet.packet_hash,url:current},'reviewer');
  assert.equal(captured.state,'captured');assert.equal(captured.lead_coverage,false);
  assert.match((await allowed.load(f.ctx,f.packet,captured)).toString(),/Current official project details/);
  f.packet.pages[0].body=Buffer.from('tampered');
  await assert.rejects(f.service.capture(f.ctx,f.packet,{packet_hash:f.packet.packet_hash,url:current},'reviewer'),/hash-verified saved listing/);
  assert.equal(fetches,1);
});

test('processed primary PDF reuse preserves retrieval time, binds provenance and sends no fetch',async()=>{
 const f=fixture(),body=Buffer.from('%PDF- retained official document'),digest=sha(body),id='00000000-0000-4000-8000-000000000099';
 await f.artifacts.put(body);let fetches=0;
 const item={source_id:f.packet.source_id,status:'processed',reviewed_lead_ids:['lead'],payload:{manual_capture:{confidence:'primary',evidence:[{url:'https://example.gov/detail',content_sha256:digest,retrieved_at:'2024-12-06T00:00:00Z'}]}}};
 const service=supportingCapture({artifacts:f.artifacts,serverKey:'private-test-key',loadReviewedIntake:async()=>item,fetcher:()=>{fetches++;throw Error('no fetch');}});
 const input={packet_hash:f.packet.packet_hash,url:'https://example.gov/detail',reuse_intake_id:id,content_sha256:digest};
 const capture=await service.capture(f.ctx,f.packet,input,'reviewer');
 assert.equal(capture.fresh_capture,false);assert.equal(capture.lead_coverage,false);assert.equal(capture.retrieved_at,'2024-12-06T00:00:00Z');
 assert.deepEqual(await service.load(f.ctx,f.packet,capture),body);assert.equal(fetches,0);
 const portable=await service.portable(f.ctx,f.packet,capture),later={...f.packet,request_id:'later-request',task_id:'later-task',packet_hash:'later-hash'};
 const rebound=await service.rebind(f.ctx,later,portable);
 assert.deepEqual(await service.load(f.ctx,later,rebound),body);assert.equal(rebound.retrieved_at,capture.retrieved_at);assert.equal(fetches,0);
 item.payload.manual_capture.note='changed';await assert.rejects(service.load(f.ctx,later,rebound),/primary evidence/);delete item.payload.manual_capture.note;
 await assert.rejects(service.load(f.ctx,{...f.packet,task_id:'foreign'},capture),/provenance/);
 item.payload.manual_capture.confidence='secondary';await assert.rejects(service.load(f.ctx,f.packet,capture),/primary evidence/);
 item.payload.manual_capture.confidence='primary';item.status='pending';await assert.rejects(service.capture(f.ctx,f.packet,input,'reviewer'),/primary evidence/);
 item.status='processed';item.source_id='foreign';await assert.rejects(service.capture(f.ctx,f.packet,input,'reviewer'),/primary evidence/);
 item.source_id=f.packet.source_id;item.reviewed_lead_ids=[];await assert.rejects(service.capture(f.ctx,f.packet,input,'reviewer'),/primary evidence/);
 item.reviewed_lead_ids=['lead'];f.saved.set(capture.local_path,Buffer.from('tampered'));await assert.rejects(service.load(f.ctx,f.packet,capture),/hash/);
});
test('official supporting evidence binds date, bytes and exact request; it is not cached as reusable coverage',async()=>{
  const f=fixture(),capture=await f.service.capture(f.ctx,f.packet,{packet_hash:f.packet.packet_hash,url:'https://example.gov/detail'},'reviewer');
  assert.equal(capture.lead_coverage,false);
  const evidence={...capture,locator:'saved document',excerpt:'"award_date":"2026-10-03"'};
  const review=result(f.packet);review.findings[0].payload.award_date='2026-10-03';delete review.findings[0].payload.deadline;
  delete review.findings[0].payload.work_performance_locations;
  review.findings[0].supporting_evidence=[evidence];
  assert.throws(()=>validateInterpretation(f.packet,review),/Supporting document/);
  validateInterpretation(f.packet,review,{verifiedSupporting:true});
  await verifyEvidenceSpans(f.packet,review,{loadSupporting:e=>f.service.load(f.ctx,f.packet,e)});
  const planned=planInterpretationIntake(f.packet,review,intakeBefore(),{}, {verifiedSupporting:true});
  assert.equal(planned.manifest.rows.length,1);
  const persisted=planned.manifest.rows[0].row.payload.manual_capture.evidence;
  assert.equal(persisted[1].content_sha256,evidence.content_sha256);
  assert.equal(persisted[1].url,'https://example.gov/detail');
  assert.equal(persisted[1].capture_receipt,undefined);
  review.findings[0].payload.award_date='2026-10-04';
  await assert.rejects(verifyEvidenceSpans(f.packet,review,{loadSupporting:e=>f.service.load(f.ctx,f.packet,e)}),/award_date lacks/);
  review.findings[0].payload.award_date='2026-10-03';
  assert.deepEqual(cacheReviewedFacts({facts:[]},f.packet,review).facts,[]);
  await assert.rejects(f.service.load(f.ctx,{...f.packet,task_id:'foreign'},evidence),/provenance/);
  await assert.rejects(f.service.load(f.ctx,f.packet,{...evidence,url:'https://example.gov/other'}),/provenance/);
  f.saved.set(evidence.local_path,Buffer.from('changed'));
  await assert.rejects(f.service.load(f.ctx,f.packet,evidence),/hash/);
});
test('verified supporting work-site evidence qualifies the requested city without trusting unchecked evidence',async()=>{
  const body='{"site":"Texarkana","deadline":"2026-10-30"}';
  const f=fixture(async()=>new Response(body,{headers:{'Content-Type':'application/json'}}));
  f.ctx.request.requested_search_areas=[{area_type:'city',city_name:'Texarkana',state_code:'AR'}];
  f.ctx.task.query_window={from:'2026-10-01',to:'2026-10-31',date_basis:'deadline'};
  f.packet=makeInterpretationPacket(f.ctx);
  const captured=await f.service.capture(f.ctx,f.packet,{packet_hash:f.packet.packet_hash,url:'https://example.gov/detail'},'reviewer');
  const review=result(f.packet);
  review.findings[0].supporting_evidence=[{...captured,locator:'saved document',excerpt:body}];
  assert.throws(()=>validateFindingBounds(f.packet,review),/location/);
  await verifyEvidenceSpans(f.packet,review,{loadSupporting:e=>f.service.load(f.ctx,f.packet,e)});
  validateFindingBounds(f.packet,review,{verifiedSupporting:true});
  f.packet.request_scope.requested_search_areas=[{area_type:'city',city_name:'Little Rock',state_code:'AR'}];
  assert.throws(()=>validateFindingBounds(f.packet,review,{verifiedSupporting:true}),/location/);
  f.packet.request_scope.requested_search_areas=[{area_type:'city',city_name:'Texarkana',state_code:'AR'}];
  f.packet.query_window.to='2026-10-04';
  assert.throws(()=>validateFindingBounds(f.packet,review,{verifiedSupporting:true}),/qualifying date/);
});

test('forged private receipts, unreviewed URLs, expired methods and blocked redirects cannot become evidence',async()=>{
  const f=fixture();
  for(const url of ['https://evil.gov/detail','https://127.0.0.1/','https://example.gov/detail?token=secret'])
    await assert.rejects(f.service.capture(f.ctx,f.packet,{packet_hash:f.packet.packet_hash,url},'reviewer'),/verified method/);
  await assert.rejects(f.service.capture(f.ctx,f.packet,{packet_hash:'wrong',url:'https://example.gov/detail'},'reviewer'),/exact packet/);
  const path=await f.artifacts.put({kind:'supporting-capture-v1',state:'captured',signature:'0'.repeat(64)});
  await assert.rejects(f.service.load(f.ctx,f.packet,{capture_receipt:path}),/signature/);
  f.ctx.capability.verified_until='2020-01-01';
  await assert.rejects(f.service.capture(f.ctx,f.packet,{},'reviewer'),/expired/);
  const blocked=fixture(async()=>new Response(null,{status:302,headers:{location:'https://evil.gov/'}}));
  const receipt=await blocked.service.capture(blocked.ctx,blocked.packet,{packet_hash:blocked.packet.packet_hash,url:'https://example.gov/detail'},'reviewer');
  assert.equal(receipt.state,'blocked');assert.equal(receipt.lead_coverage,false);
  await assert.rejects(blocked.service.load(blocked.ctx,blocked.packet,receipt),/provenance/);
});

test('signed supporting facts rebind across requests without fetching and recheck document, listing, method and bounds',async()=>{
  let fetches=0;
  const f=fixture(async()=>{fetches++;return new Response('{"city":"Texarkana","deadline":"2026-10-30"}',{headers:{'Content-Type':'application/json'}});});
  const capture=await f.service.capture(f.ctx,f.packet,{packet_hash:f.packet.packet_hash,url:'https://example.gov/detail'},'reviewer');
  const evidence={...capture,locator:'saved document',excerpt:'{"city":"Texarkana","deadline":"2026-10-30"}'};
  const review=result(f.packet);review.findings[0].supporting_evidence=[evidence];
  await verifyEvidenceSpans(f.packet,review,{loadSupporting:e=>f.service.load(f.ctx,f.packet,e)});
  const portable=await f.service.portable(f.ctx,f.packet,evidence);
  const cached=cacheReviewedFacts({facts:[]},f.packet,review,{portableSupporting:new Map([['24-17',[portable]]])});
  const later={...f.packet,request_id:'later-request',task_id:'later-task',packet_hash:'b'.repeat(64),
    query_window:{from:'2026-10-01',to:'2026-11-01',date_basis:'deadline'},
    pages:f.packet.pages.map(page=>({...page,run_id:'later-run'}))};
  assert.equal(extractionKey(later,f.ctx.capability.method_spec),extractionKey(f.packet,f.ctx.capability.method_spec));
  const reused=evaluateFacts(later,cached),finding=reused.findings[0];
  finding.supporting_evidence=await Promise.all(finding.supporting_evidence.map(e=>f.service.rebind(f.ctx,later,e)));
  assert.equal(finding.evidence[0].run_id,'later-run');
  assert.equal(finding.supporting_evidence[0].retrieved_at,capture.retrieved_at);
  await verifyEvidenceSpans(later,reused,{loadSupporting:e=>f.service.load(f.ctx,later,e)});
  validateFindingBounds(later,reused,{verifiedSupporting:true});
  assert.equal(fetches,1);
  await assert.rejects(f.service.load(f.ctx,f.packet,finding.supporting_evidence[0]),/provenance/);
  later.query_window.from='2027-01-01';later.query_window.to='2027-12-31';
  assert.throws(()=>validateFindingBounds(later,reused,{verifiedSupporting:true}),/qualifying date/);
  later.request_scope={...later.request_scope,requested_search_areas:[{area_type:'city',city_name:'Little Rock',state_code:'AR'}]};
  later.query_window={from:'2026-10-01',to:'2026-11-01',date_basis:'deadline'};
  assert.throws(()=>validateFindingBounds(later,reused,{verifiedSupporting:true}),/location/);
  for(const changed of [{...later,source_id:'other-source'},{...later,method_version:'changed'},
    {...later,pages:later.pages.map(p=>({...p,content_sha256:'c'.repeat(64)}))}])
    await assert.rejects(f.service.rebind(f.ctx,changed,portable),/current listing and method/);
  const spec=f.ctx.capability.method_spec;
  f.ctx.capability.method_spec={...spec,check_instructions:'Changed method'};
  await assert.rejects(f.service.rebind(f.ctx,later,portable),/current listing and method/);
  f.ctx.capability.method_spec=spec;
  const forged=await f.artifacts.put({kind:'supporting-fact-v1',signature:'0'.repeat(64)});
  await assert.rejects(f.service.rebind(f.ctx,later,{...portable,reusable_receipt:forged}),/signature/);
  const unsigned=await f.artifacts.put({kind:'supporting-fact-v1'});
  await assert.rejects(f.service.rebind(f.ctx,later,{...portable,reusable_receipt:unsigned}),/signature/);
  f.saved.set(portable.local_path,Buffer.from('changed'));
  await assert.rejects(f.service.rebind(f.ctx,later,portable),/hash/);
  f.saved.delete(portable.local_path);
  await assert.rejects(f.service.rebind(f.ctx,later,portable),/Missing artifact/);
  f.ctx.capability.verified_until='2020-01-01';
  await assert.rejects(f.service.rebind(f.ctx,later,portable),/expired/);
});

test('an exactly reviewed structured row is replaced rather than left as an ambiguous duplicate',()=>{
  const f=fixture(),review=result(f.packet),record={Description:'Janitorial services',generated_internal_id:'24-17'};
  const excerpt=JSON.stringify(record);review.findings[0].evidence[0].excerpt=excerpt;
  const cached=cacheReviewedFacts({version:1,facts:[{page_index:0,record,title:'',excerpt,locator:'row 1'}]},f.packet,review);
  const reused=evaluateFacts(f.packet,cached);
  assert.equal(cached.facts.length,1);assert.equal(reused.findings.length,1);assert.equal(reused.unresolved.length,0);
  const other=cacheReviewedFacts({version:1,facts:[{page_index:0,record,title:'',excerpt:excerpt+' unrelated',locator:'row 1'}]},f.packet,review);
  assert.equal(evaluateFacts(f.packet,other).unresolved.length,1);
});

test('the worker reuses a signed cached positive without AI, stages once and preserves lease checkpoints',async()=>{
  let aiCalls=0,reportedError,publicRecovered=false,supportingCalls=0;
  const f=fixture(async()=>new Response('{"site":"Texarkana","deadline":"2026-10-30"}',{headers:{'Content-Type':'application/json'}}));
  const capture=await f.service.capture(f.ctx,f.packet,{packet_hash:f.packet.packet_hash,url:'https://example.gov/detail'},'reviewer');
  const review=result(f.packet);review.findings[0].supporting_evidence=[{...capture,locator:'saved document',excerpt:'{"site":"Texarkana","deadline":"2026-10-30"}'}];
  const portable=await f.service.portable(f.ctx,f.packet,review.findings[0].supporting_evidence[0]);
  f.ctx.request.search_windows.opportunity={from:'2026-10-01',to:'2026-11-01',date_basis:'deadline'};
  f.ctx.request.workflow_control={};f.ctx.request.initiated_by='reviewer';
  f.ctx.task.query_window=f.ctx.request.search_windows.opportunity;f.ctx.task.state='needs_interpretation';
  const later=makeInterpretationPacket(f.ctx),cached=cacheReviewedFacts({version:1,facts:[]},f.packet,review,{portableSupporting:new Map([['24-17',[portable]]])});
  const worker={id:'worker',kind:'process',dedupe_key:`api-workflow:${f.ctx.request.id}`,search_request_id:f.ctx.request.id,state:'running',lease_token:'lease',checkpoint:{stage:'interpret'}};
  const tables={procurement_search_requests:[f.ctx.request],procurement_request_targets:[{id:f.ctx.task.target_id,search_request_id:f.ctx.request.id}],
    procurement_coverage_tasks:[f.ctx.task],procurement_jobs:[f.ctx.job,worker],procurement_sources:[f.ctx.source],
    procurement_source_capabilities:[f.ctx.capability],procurement_runs:f.ctx.runs,procurement_public_captures:f.ctx.captures,
    procurement_extraction_cache:[{cache_key:extractionKey(later,f.ctx.capability.method_spec),facts:cached}],
    procurement_interpretations:[],procurement_intake_items:[],procurement_request_sources:[],procurement_usage_ledger:[],procurement_intake_leads:[]};
  let claim=true,savedInterpretation;
  const db={from(table){if(table==='procurement_capture_reads')table='procurement_public_captures';
    const filters=[];let single=false,operation,update;
    const query={select(){return this;},eq(k,v){filters.push(r=>k==='checkpoint'?JSON.stringify(r[k])===v:r[k]===v);return this;},in(k,v){filters.push(r=>v.includes(r[k]));return this;},
      neq(k,v){filters.push(r=>r[k]!==v);return this;},limit(){return this;},
      contains(k,v){filters.push(r=>v.bonfire_access_holds.every(h=>r[k]?.bonfire_access_holds?.some(saved=>Object.entries(h).every(([key,value])=>saved[key]===value))));return this;},
      order(){return this;},range(){return this;},maybeSingle(){single=true;return this;},
      update(value){update=value;return this;},
      upsert(value){operation=()=>{for(const row of [].concat(value))if(!tables[table].some(r=>r.id===row.id))tables[table].push(row);};return this;},
      then(resolve,reject){return Promise.resolve().then(()=>{operation?.();const data=(tables[table]??[]).filter(r=>filters.every(fn=>fn(r)));if(update)data.forEach(row=>Object.assign(row,update));return {data:single?data[0]??null:data};}).then(resolve,reject);}};
    return query;
  },async rpc(name,args){
    if(name==='claim_procurement_workflow_job'){const data=claim?worker:null;claim=false;return {data};}
    if(name==='checkpoint_procurement_workflow'){assert.equal(args.p_lease,'lease');worker.checkpoint=args.p_checkpoint;worker.state=args.p_state;return {data:true};}
    if(name==='reserve_procurement_interpretation'){savedInterpretation={id:'interpretation',revision:1};return {data:savedInterpretation};}
    if(name==='finalize_procurement_interpretation'){savedInterpretation.staging_receipt=args.p_receipt;return {data:savedInterpretation};}
    if(name==='refine_procurement_extraction'){tables.procurement_extraction_cache[0].facts=args.p_facts;return {data:true};}
    throw Error('Unexpected fixture RPC');
  }};
  const workflow=hostedWorkflow({db,project:'zreplhkoxswtzxlchtjf',serverKey:()=> 'private-test-key',artifacts:f.artifacts,
    supportingFetch:async()=>{supportingCalls++;return publicRecovered?new Response('<html><title>Facilities maintenance services</title><main>Official scope</main></html>',{headers:{'Content-Type':'text/html'}}):new Response('Blocked',{status:403});},
    aiConfig:{enabled:true},reportError:(_id,error)=>{reportedError=error;},ai:async()=>{aiCalls++;throw Error('Ambiguous row requires AI review');}});
  assert.equal(await workflow.step(),true);
  assert.equal(aiCalls,0);assert.equal(worker.state,'pending');assert.equal(worker.checkpoint.cache_hits,1);
  assert.deepEqual(worker.checkpoint.interpreted_task_ids,[f.ctx.task.id]);assert.equal(tables.procurement_intake_items.length,1);
  assert.equal(await workflow.step(),false);assert.equal(tables.procurement_intake_items.length,1);
  tables.procurement_extraction_cache[0].facts.facts.push({page_index:0,locator:'unstructured',unstructured:true,excerpt:'Unknown maintenance',title:''});
  claim=true;worker.checkpoint={stage:'interpret'};
  await workflow.step();assert.equal(aiCalls,1);assert.equal(worker.state,'blocked');
  assert.equal(worker.checkpoint.error_code,'workflow_stage_failed');assert.doesNotMatch(worker.checkpoint.next_action,/Ambiguous row/);assert.equal(tables.procurement_intake_items.length,1);
  // Listing-only Bonfire gaps never spend another AI call guessing inaccessible details.
  const row={ProjectID:'249097',ProjectName:'Facilities maintenance services',DateClose:'2026-10-30 17:00:00'};
  const listing=Buffer.from(JSON.stringify({success:1,payload:{projects:{249097:row}}}));
  Object.assign(f.ctx.capability.method_spec,{response_format:'bonfire-projects-v1',max_records:100,
    urls:['https://example.gov/PublicPortal/getOpenPublicOpportunitiesSectionData']});
  Object.assign(f.ctx.captures[0],{content_base64:listing.toString('base64'),content_sha256:sha(listing),content_type:'application/json'});
  f.ctx.runs[0].detail.content_sha256=sha(listing);
  const listingPacket=makeInterpretationPacket(f.ctx);
  tables.procurement_extraction_cache=[{cache_key:extractionKey(listingPacket,f.ctx.capability.method_spec),facts:{version:1,facts:[{page_index:0,record:row,title:row.ProjectName,excerpt:JSON.stringify(row),locator:'row 1'}]}}];
  claim=true;worker.checkpoint={stage:'interpret'};
  await workflow.step();assert.equal(aiCalls,1);assert.equal(worker.state,'pending',reportedError?.message);
  assert.equal(worker.checkpoint.bonfire_details[f.ctx.task.id].projects[0].state,'blocked');
  claim=true;await workflow.step();assert.equal(aiCalls,1);
  assert.deepEqual(worker.checkpoint.interpreted_task_ids,[f.ctx.task.id]);assert.equal(tables.procurement_intake_items.length,1);
  const savedReview={id:'preserved',is_current:true,request_id:f.ctx.request.id,task_id:f.ctx.task.id,packet_hash:listingPacket.packet_hash,
    result:{findings:[],exclusions:[],unresolved:[{reason:'Previously reviewed scope'}]}};
  tables.procurement_interpretations.push(savedReview);
  publicRecovered=true;worker.state='blocked';
  const captured=await workflow.captureSupporting(f.ctx.request.id,f.ctx.task.id,{packet_hash:listingPacket.packet_hash,url:listingPacket.project_links[0].url},'reviewer');
  assert.equal(captured.continuation,'saved');assert.equal(worker.state,'pending');assert.deepEqual(worker.checkpoint.bonfire_access_holds,[]);
  assert.deepEqual(worker.checkpoint.interpreted_task_ids,[]);
  claim=true;await workflow.step();
  assert.equal(tables.procurement_intake_items.length,1);assert.equal(aiCalls,1);
  assert.deepEqual(worker.checkpoint.interpreted_task_ids,[f.ctx.task.id],reportedError?.stack??JSON.stringify(worker.checkpoint));
  assert.equal(tables.procurement_interpretations[0],savedReview);
  const read=await workflow.readSupporting(f.ctx.request.id,f.ctx.task.id,captured);
  assert.match(read.review,/Official scope/);
  await assert.rejects(workflow.readSupporting(f.ctx.request.id,f.ctx.task.id,{...captured,content_sha256:'f'.repeat(64)}),/provenance/);
  const progress=worker.checkpoint.bonfire_details[f.ctx.task.id];
  progress.projects[0].state='attempt_pending';worker.state='blocked';
  worker.checkpoint.bonfire_access_holds=[{source_id:f.packet.source_id,method_hash:progress.method_hash}];
  const calls=supportingCalls,input={packet_hash:listingPacket.packet_hash,url:listingPacket.project_links[0].url};
  await assert.rejects(workflow.captureSupporting(f.ctx.request.id,f.ctx.task.id,input,'reviewer'),/Reconcile the saved uncertain capture/);
  const reconciled=await workflow.captureSupporting(f.ctx.request.id,f.ctx.task.id,{...input,saved_evidence:captured},'reviewer');
  assert.equal(reconciled.continuation,'saved');assert.equal(supportingCalls,calls);
  assert.deepEqual(worker.checkpoint.bonfire_access_holds,[]);
});
