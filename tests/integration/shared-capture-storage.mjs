import {captureDigest} from '../helpers/capture-digest.mjs';
// Operator-invoked full affected-data rehearsal. Local PostgreSQL 17 only;
// encrypted capture archive/key/catalog arrive on stdin, never command arguments.
import {readFile,writeFile,mkdtemp} from 'node:fs/promises';
import {createDecipheriv,createHash} from 'node:crypto';
import {spawn,execFileSync} from 'node:child_process';
import {createServer} from 'node:net';
import {resolve,join,basename} from 'node:path';
import pg from 'pg';

let text='';for await(const chunk of process.stdin)text+=chunk;
const input=JSON.parse(text);text='';
const key=Buffer.from(input.key??'','base64');
const root=resolve('outputs/deployment/shared-capture-build');
const bin=resolve(process.env.CAPTURE_REHEARSAL_PG_BIN??join(root,'runtime/pgsql/bin'));
const archive=resolve(input.folder??'');
if(key.length!==32||!/^capture-bodies-\d+$/.test(basename(archive))||
  resolve('outputs/deployment/scheduling-backup-readiness',basename(archive))!==archive)
  throw Error('Explicit approved encrypted capture archive required');
const exe=name=>join(bin,name+(process.platform==='win32'?'.exe':''));
const options={windowsHide:true,stdio:'pipe',encoding:'utf8',timeout:60000};
const version=execFileSync(exe('postgres'),['--version'],options).trim();
if(!/PostgreSQL\) 17\./.test(version))throw Error('PostgreSQL 17 rehearsal runtime required');
const unpack=async name=>{
  const bytes=await readFile(join(archive,name)),d=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
  d.setAuthTag(bytes.subarray(12,28));return Buffer.concat([d.update(bytes.subarray(28)),d.final()]);
};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const expansion=await readFile('supabase/migrations/20261214000100_shared_capture_bodies.sql','utf8');
const switchSQL=await readFile('scripts/sql/cutover-shared-capture-bodies.sql','utf8');
const inverseSQL=await readFile('scripts/sql/rollback-shared-capture-bodies.sql','utf8');
const manifest=JSON.parse((await unpack('manifest.json.aes')).toString());
if(manifest.rows.length!==manifest.captures||new Set(manifest.rows.map(r=>r.run_id)).size!==manifest.captures)throw Error('Incomplete capture recovery manifest');
const exportReceipt=JSON.parse(await readFile(join(archive,'export-receipt.json'),'utf8'));
const recoveryReceipt=JSON.parse(await readFile(join(archive,'independent-restore-receipt.json'),'utf8'));
if(!exportReceipt.source_inventory_stable||!recoveryReceipt.independent_process||!recoveryReceipt.all_encoded_and_decoded_hashes_match||
  exportReceipt.captures!==manifest.captures||recoveryReceipt.captures!==manifest.captures||recoveryReceipt.unique_bodies!==manifest.unique_bodies)
  throw Error('Complete independently verified affected-data archive required');
const folder=await mkdtemp(join(root,input.restore?'restore-':'rehearsal-'));
const port=await new Promise(resolvePort=>{
  const s=createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolvePort(p));});
});
let started=false,pool,stage='start';
const seconds=start=>Math.round((Date.now()-start)/10)/100;
const elapsed={};
try{
  execFileSync(exe('initdb'),['-D',join(folder,'data'),'-U','postgres','--auth=trust','--encoding=UTF8','--locale=C'],options);
  execFileSync(exe('pg_ctl'),['-D',join(folder,'data'),'-l',join(folder,'postgres.log'),'-o',`-h 127.0.0.1 -p ${port} -F`,'-w','start'],{...options,stdio:'ignore'});
  started=true;pool=new pg.Pool({host:'127.0.0.1',port,user:'postgres',database:'postgres',max:1,
    connectionTimeoutMillis:10000,options:'-c timezone=UTC -c statement_timeout=60000'});
  await pool.query('create role anon;create role authenticated;create role service_role bypassrls;create table procurement_sources(id uuid primary key);create table procurement_runs(id uuid primary key)');
  await pool.query('insert into procurement_sources select unnest($1::uuid[])',[[...new Set(manifest.rows.map(r=>r.source_id))]]);
  await pool.query('insert into procurement_runs select unnest($1::uuid[])',[manifest.rows.map(r=>r.run_id)]);
  const schema=input.schema;
  const columns=schema.columns.map(c=>`"${c.name}" ${c.type}${c.not_null?' not null':''}${c.default?' default '+c.default:''}`);
  await pool.query('create table procurement_public_captures('+columns.join(',')+')');
  for(const c of schema.constraints)await pool.query(`alter table procurement_public_captures add constraint "${c.name}" ${c.definition}`);
  await pool.query('create index procurement_public_captures_identity_idx on procurement_public_captures(source_id,final_url,content_sha256)');
  await pool.query('alter table procurement_public_captures enable row level security;grant select,insert,update,delete,truncate,references,trigger on procurement_public_captures to service_role');
  async function qualify(){
    await pool.query("select set_config('procurement.capture_release_sha256',$1,false),set_config('procurement.capture_backup_sha256',$2,false)",[sha(expansion+switchSQL+inverseSQL),sha(await readFile(join(archive,'manifest.json.aes')))]);
    await pool.query(switchSQL);
  }
  if(input.restore){await pool.query(expansion);await qualify();}
  stage='restore encrypted capture data';
  const loadedAt=Date.now();let batch=[],bytes=0,loaded=0;
  async function flush(){
    if(!batch.length)return;
    const statement=input.restore?'select public.store_procurement_capture(value) from jsonb_array_elements($1::jsonb)':
      'insert into procurement_public_captures select * from jsonb_to_recordset($1::jsonb) as c(run_id uuid,source_id uuid,requested_url text,final_url text,content_type text,content_sha256 text,content_base64 text,retrieved_at timestamptz)';
    await pool.query(statement,[JSON.stringify(batch)]);loaded+=batch.length;batch=[];bytes=0;
    if(loaded%500<50)console.log('Isolated captures loaded: '+loaded+'/'+manifest.captures);
  }
  for(const row of manifest.rows){
    const encoded=await unpack(row.base64_sha256+'.aes');
    if(sha(encoded)!==row.base64_sha256||sha(Buffer.from(encoded.toString(),'base64'))!==row.content_sha256||encoded.length!==row.content_base64_characters)throw Error('Encrypted capture byte verification failed');
    if(bytes+encoded.length>8000000||batch.length>=50)await flush();
    batch.push({run_id:row.run_id,source_id:row.source_id,requested_url:row.requested_url,final_url:row.final_url,content_type:row.content_type,
      content_sha256:row.content_sha256,content_base64:encoded.toString(),retrieved_at:row.retrieved_at});bytes+=encoded.length;
  }
  await flush();elapsed.load_seconds=seconds(loadedAt);
  const digest=relation=>captureDigest(pool,relation,{expectedCount:manifest.captures,onProgress:verified=>{
    if(verified%1000<50)console.log('Hashed capture rows: '+verified+'/'+manifest.captures);
  }});
  const sizes=async()=> (await pool.query("select coalesce(sum(pg_total_relation_size(relid)),0)::text as total_bytes from pg_stat_user_tables where schemaname='public' and relname in ('procurement_public_captures','procurement_capture_bodies')")).rows[0].total_bytes;
  const sourceDigest=await digest(input.restore?'procurement_capture_reads':'procurement_public_captures');
  const before=await sizes();
  if(input.expected_digest&&sourceDigest!==input.expected_digest)throw Error('Independent restored capture digest differs');
  if(!input.restore){
    stage='backfill and clear';await pool.query(expansion);
    async function batches(fn,args=[]){
      let cursor=null,scanned=0,changed=0;
      for(;;){
        const placeholders=[...args,cursor,50,16000000].map((_,i)=>'$'+(i+1)).join(',');
        const r=(await pool.query(`select public.${fn}(${placeholders}) as r`,[...args,cursor,50,16000000])).rows[0].r;
        scanned+=r.scanned;changed+=r.changed;if(!r.scanned)break;cursor=r.last_run_id;
      }
      return {scanned,changed};
    }
    const start=Date.now(),backfill=await batches('backfill_procurement_capture_bodies');
    elapsed.backfill_seconds=seconds(start);const expanded=await sizes();
    if(await digest('procurement_capture_reads')!==sourceDigest)throw Error('Expanded capture digest differs');
    await qualify();const clearStart=Date.now(),clear=await batches('rewrite_procurement_capture_inline',[false]);
    elapsed.clear_seconds=seconds(clearStart);
    if(await digest('procurement_capture_reads')!==sourceDigest)throw Error('Shared-only capture digest differs');
    const beforeVacuum=await sizes();await pool.query('vacuum analyze procurement_public_captures');
    const shared=await sizes();
    stage='inverse verification';await batches('rewrite_procurement_capture_inline',[true]);await pool.query(inverseSQL);
    if(await digest('procurement_public_captures')!==sourceDigest)throw Error('Inverse capture digest differs');
    const stats=(await pool.query('select count(*)::int as bodies,sum(encoded_bytes)::text as unique_encoded_bytes from procurement_capture_bodies')).rows[0];
    if(stats.bodies!==manifest.unique_bodies)throw Error('Distinct encoded body cardinality differs');
    const receipt={checked_at:new Date().toISOString(),postgres:version,captures:manifest.captures,unique_encoded_bodies:stats.bodies,unique_encoded_bytes:stats.unique_encoded_bytes,
      source_digest:sourceDigest,all_hydrated_and_inverse_digests_match:true,backfill,clear,legacy_relation_bytes:before,expanded_relation_bytes:expanded,
      shared_before_vacuum_relation_bytes:beforeVacuum,shared_after_ordinary_vacuum_relation_bytes:shared,
      measured_relation_reduction_bytes:Number(before)-Number(shared),elapsed,
      scope:'Full affected capture metadata/bodies and original constraints; unchanged source/run parents represented by their actual key sets. Not full database/Auth/Storage recovery.'};
    await writeFile(join(folder,'rehearsal-receipt.json'),JSON.stringify(receipt,null,2));
    await writeFile(join(root,'full-rehearsal-receipt.json'),JSON.stringify(receipt,null,2));
    console.log(JSON.stringify(receipt));
    stage='independent shared-layout restore';
    await new Promise((resolveChild,reject)=>{
      const child=spawn(process.execPath,[resolve('tests/integration/shared-capture-storage.mjs')],{windowsHide:true,stdio:['pipe','inherit','inherit']});
      child.once('error',reject);child.once('exit',code=>code===0?resolveChild():reject(Error('Independent restore process failed')));
      child.stdin.end(JSON.stringify({...input,restore:true,expected_digest:sourceDigest}));
    });
  }else{
    const receipt={checked_at:new Date().toISOString(),postgres:version,captures:manifest.captures,source_digest:sourceDigest,
      independent_process:true,encrypted_archive_key_recovery:true,shared_layout_reconstructed:true,exact_capture_digest_matches:true,elapsed};
    await writeFile(join(root,'independent-full-restore-receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
  }
}catch(error){console.error(JSON.stringify({rehearsal:'failed',stage,code:error.code??'verification_failed'}));process.exitCode=1;}
finally{
  key.fill(0);if(pool)await pool.end();
  if(started)execFileSync(exe('pg_ctl'),['-D',join(folder,'data'),'-m','fast','-w','stop'],{...options,stdio:'ignore'});
}
