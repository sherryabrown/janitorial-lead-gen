import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';

export async function verifySharedCaptureStorage({sql,api,sourceId,serverToken,userTokens}) {
  const runIds=[randomUUID(),randomUUID()],body=Buffer.from('Shared native capture fixture'),hash=createHash('sha256').update(body).digest('hex');
  for(const id of runIds)await sql.query("insert into procurement_runs(id,source_id,started_at,status,record_count,detail) values($1,$2,now(),'partial',0,'{}')",[id,sourceId]);
  const payload=run_id=>({p_capture:{run_id,source_id:sourceId,requested_url:'https://example.gov/native',final_url:'https://example.gov/native',
    content_type:'text/plain',content_sha256:hash,content_base64:body.toString('base64')},p_ignore_existing:false});
  for(const token of [undefined,...userTokens]){
    assert.ok([401,403].includes((await api('rpc/store_procurement_capture',token,payload(runIds[0]))).status));
    for(const relation of ['procurement_capture_bodies','procurement_capture_reads'])assert.ok([401,403].includes((await api(relation+'?select=*&limit=1',token)).status));
  }
  const results=await Promise.all(runIds.map(id=>api('rpc/store_procurement_capture',serverToken,payload(id))));
  assert.ok(results.every(r=>[200,204].includes(r.status)),JSON.stringify(results));
  assert.equal((await sql.query('select count(*)::int n from procurement_capture_bodies where content_sha256=$1',[hash])).rows[0].n,1);
  const read=await api('procurement_capture_reads?run_id=eq.'+runIds[0],serverToken);
  assert.equal(read.status,200);assert.equal(read.body[0].content_base64,body.toString('base64'));assert.equal('body_key' in read.body[0],false);
  assert.ok(Number.isFinite(Date.parse(read.body[0].retrieved_at)));
  const args={p_run_id:runIds[0],p_digest:hash,p_decoded_bytes:body.length};
  for(const jwt of [undefined,...userTokens]) {
    assert.ok([401,403].includes((await api('rpc/read_procurement_capture_artifact',jwt,{p_digest:hash})).status));
    assert.ok([401,403].includes((await api('rpc/register_procurement_capture_artifact',jwt,args)).status));
    assert.ok([401,403].includes((await api('rpc/store_procurement_capture_with_artifact',jwt,{p_capture:payload(runIds[0]).p_capture,p_decoded_bytes:body.length})).status));
  }
  assert.ok([401,403].includes((await api('procurement_capture_artifacts?select=*',serverToken)).status));
  const register=values=>api('rpc/register_procurement_capture_artifact',serverToken,values);
  assert.deepEqual(await register({...args,p_decoded_bytes:1}),{status:200,body:false});
  const aliases=await Promise.all([register(args),register({...args,p_run_id:runIds[1]})]);
  assert.deepEqual(aliases,[{status:200,body:true},{status:200,body:true}]);
  assert.equal((await sql.query('select count(*)::int n from procurement_capture_artifacts')).rows[0].n,1);
  assert.deepEqual((await api('rpc/read_procurement_capture_artifact',serverToken,{p_digest:hash})).body,
    [{content_base64:body.toString('base64'),decoded_bytes:body.length}]);
  const atomicRun=randomUUID(),atomicBody=Buffer.from('Atomic capture artifact fixture');
  const atomicHash=createHash('sha256').update(atomicBody).digest('hex');
  await sql.query("insert into procurement_runs(id,source_id,started_at,status,record_count) values($1,$2,now(),'partial',0)",[atomicRun,sourceId]);
  const atomicPayload={p_capture:{...payload(atomicRun).p_capture,content_sha256:atomicHash,content_base64:atomicBody.toString('base64')},p_decoded_bytes:1};
  assert.equal((await api('rpc/store_procurement_capture_with_artifact',serverToken,atomicPayload)).status,400);
  assert.equal((await sql.query('select count(*)::int n from procurement_public_captures where run_id=$1',[atomicRun])).rows[0].n,0);
  assert.equal((await sql.query('select count(*)::int n from procurement_capture_bodies where content_sha256=$1',[atomicHash])).rows[0].n,0);
  assert.ok([200,204].includes((await api('rpc/store_procurement_capture_with_artifact',serverToken,
    {...atomicPayload,p_decoded_bytes:atomicBody.length})).status));
  assert.deepEqual((await api('rpc/read_procurement_capture_artifact',serverToken,{p_digest:atomicHash})).body,
    [{content_base64:atomicBody.toString('base64'),decoded_bytes:atomicBody.length}]);
  assert.equal((await api('rpc/store_procurement_capture',serverToken,payload(runIds[0]))).status,409);
  assert.ok([200,204].includes((await api('rpc/store_procurement_capture',serverToken,{...payload(runIds[0]),p_ignore_existing:true})).status));
  for(const [fn,args] of [['backfill_procurement_capture_bodies',{}],['rewrite_procurement_capture_inline',{p_restore:false}]])
    assert.ok([401,403].includes((await api('rpc/'+fn,serverToken,args)).status));
  // During expansion an older writer can still race the RPC without its advisory lock.
  const legacyRun=randomUUID(),legacy=Buffer.from('Legacy writer wins this run'),losing=Buffer.from('Ignored concurrent new body');
  await sql.query("insert into procurement_runs(id,source_id,started_at,status,record_count) values($1,$2,now(),'partial',0)",[legacyRun,sourceId]);
  const client=await sql.connect();let pending;
  try{
    await client.query('begin');
    await client.query('insert into procurement_public_captures(run_id,source_id,requested_url,final_url,content_type,content_sha256,content_base64) values($1,$2,$3,$3,$4,$5,$6)',
      [legacyRun,sourceId,'https://example.gov/legacy','text/plain',createHash('sha256').update(legacy).digest('hex'),legacy.toString('base64')]);
    pending=api('rpc/store_procurement_capture',serverToken,{p_capture:{...payload(legacyRun).p_capture,content_base64:losing.toString('base64'),content_sha256:createHash('sha256').update(losing).digest('hex')},p_ignore_existing:true});
    let waiting=false;
    for(let attempt=0;attempt<100;attempt++){
      waiting=(await sql.query("select exists(select 1 from pg_stat_activity where wait_event_type='Lock' and query like '%store_procurement_capture%') as waiting")).rows[0].waiting;
      if(waiting)break;await new Promise(resolve=>setTimeout(resolve,10));
    }
    assert.equal(waiting,true,'legacy insert race reached its unique-key wait');
    await client.query('commit');assert.ok([200,204].includes((await pending).status));
    assert.equal((await sql.query('select content_base64 from procurement_capture_reads where run_id=$1',[legacyRun])).rows[0].content_base64,legacy.toString('base64'));
    assert.equal((await sql.query('select count(*)::int n from procurement_capture_bodies where content_sha256=$1',[createHash('sha256').update(losing).digest('hex')])).rows[0].n,0,'ignored race leaves no orphan body');
  }finally{await client.query('rollback');client.release();if(pending)await pending;}
  const handoff=randomUUID(),browserRun=randomUUID(),failedRun=randomUUID();
  await sql.query(`insert into procurement_access_handoffs(id,source_id,channel,tenant,checked_on,access_state,next_actor,next_action,lifecycle)
    values($1,$2,'portal','native.example.gov',current_date,'pending','researcher','Isolated browser fixture',$3)`,
  [handoff,sourceId,{version:1,events:[],attempts:[],account:{kind:'user_session'},stages:{sign_in:{state:'verified',provenance:'observed',verified_until:'2099-01-01'}}}]);
  const spec={version:1,runner_id:'authenticated-browser',access_handoff_id:handoff,urls:['https://native.example.gov/awards'],max_bytes:10000};
  const page={run_id:browserRun,url:spec.urls[0],content_type:'text/plain',content_sha256:hash,content_base64:body.toString('base64'),retrieved_at:'2026-10-02T12:00:00Z'};
  const browserArgs=pages=>({p_handoff_id:handoff,p_job_id:null,p_lease_token:null,p_method_spec:spec,p_kind:'award',p_pages:pages,p_terminal:true,p_terminal_evidence:'Isolated reviewed terminal fixture'});
  const browser=await api('rpc/record_procurement_browser_capture',serverToken,browserArgs([page]));
  assert.equal(browser.status,200);assert.equal(browser.body.status,'saved');
  const replay=await api('rpc/record_procurement_browser_capture',serverToken,browserArgs([page]));
  assert.equal(replay.status,400);assert.match(replay.body.message,/already saved/);
  const failed=await api('rpc/record_procurement_browser_capture',serverToken,browserArgs([{...page,run_id:failedRun},{...page,run_id:randomUUID(),url:'https://unreviewed.example/bids'}]));
  assert.equal(failed.status,400);
  assert.equal((await sql.query('select count(*)::int n from procurement_runs where id=$1',[failedRun])).rows[0].n,0,'browser batch rolls back its audit and capture');
  return {postgres:(await sql.query('show server_version')).rows[0].server_version,native_http_shared_writes:true,concurrent_same_body:true,
    conflict_policies:true,legacy_writer_race:true,browser_sql_replay_and_atomicity:true,original_projection:true,private_maintenance:true};
}
