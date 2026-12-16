import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {sha} from '../scripts/lib/hosted-store.mjs';
import {captureRows,captureRow,writeCapture,requireCaptureBody} from '../scripts/lib/capture-store.mjs';
import {sqlApi} from './helpers/admin-trigger-db.mjs';
import {captureDigest} from './helpers/capture-digest.mjs';

const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const expansion=await readFile('supabase/migrations/20261214000100_shared_capture_bodies.sql','utf8');
const cutover=await readFile('scripts/sql/cutover-shared-capture-bodies.sql','utf8');
const rollback=await readFile('scripts/sql/rollback-shared-capture-bodies.sql','utf8');
const payload=(n,body='Exact saved evidence',extra={})=>({run_id:id(n),source_id:id(1),requested_url:'https://example.gov/a',final_url:'https://example.gov/a',
  content_type:'text/plain',content_sha256:sha(body),content_base64:Buffer.from(body).toString('base64'),...extra});
async function setup(){
  const sql=new PGlite();
  await sql.exec(`create role anon;create role authenticated;create role service_role bypassrls;
    create table procurement_sources(id uuid primary key);create table procurement_runs(id uuid primary key);
    insert into procurement_sources values('${id(1)}'),('${id(2)}');
    insert into procurement_runs select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(10,29) n;
    create table procurement_public_captures(run_id uuid primary key references procurement_runs,source_id uuid not null references procurement_sources,
      requested_url text not null check(requested_url like 'https://%'),final_url text not null check(final_url like 'https://%'),content_type text not null,
      content_sha256 text not null check(content_sha256 ~ '^[a-f0-9]{64}$'),content_base64 text not null check(length(content_base64) between 1 and 2666668),retrieved_at timestamptz not null default now());
    alter table procurement_public_captures enable row level security;grant select,insert on procurement_public_captures to service_role;`);
  await sql.exec(expansion);return sql;
}
async function qualify(sql){
  await sql.query("select set_config('procurement.capture_release_sha256',$1,false),set_config('procurement.capture_backup_sha256',$2,false)",['a'.repeat(64),'b'.repeat(64)]);
  await sql.exec(cutover);
}

test('shared captures preserve exact encodings, metadata, timestamps and each duplicate-run policy',async()=>{
  const sql=await setup();try{
    const db=sqlApi(sql),first=payload(10,'abc',{retrieved_at:'2026-10-02T12:00:00Z'});
    assert.equal((await writeCapture(db,first)).error,undefined);
    assert.equal((await writeCapture(db,payload(11,'abc',{source_id:id(2)}))).error,undefined);
    assert.equal((await sql.query('select count(*)::int n from procurement_capture_bodies')).rows[0].n,1);
    const saved=await captureRow(db,id(10));assert.equal(saved.content_base64,first.content_base64);
    assert.equal(new Date(saved.retrieved_at).toISOString(),'2026-10-02T12:00:00.000Z');assert.equal('body_key' in saved,false);
    assert.equal((await writeCapture(db,payload(10,'different'))).error.code,'23505');
    assert.equal((await writeCapture(db,payload(10,'different'),{ignoreExisting:true})).error,undefined);
    assert.deepEqual(await captureRow(db,id(10)),saved);
    assert.equal((await sql.query('select count(*)::int n from procurement_capture_bodies')).rows[0].n,1,'ignored duplicate creates no orphan');
    assert.equal((await writeCapture(db,payload(12,'abc',{content_base64:'YWJj\n'}))).error,undefined);
    assert.equal((await sql.query('select count(*)::int n from procurement_capture_bodies')).rows[0].n,2,'encoding variants stay exact');
    assert.equal((await captureRow(db,id(12))).content_base64,'YWJj\n');
    assert.ok((await captureRow(db,id(11))).retrieved_at,'omitted timestamp retains database default');
    assert.equal((await writeCapture(db,payload(13,'abc',{content_sha256:'a'.repeat(64)}))).error!==undefined,true);
    const count=(await sql.query('select count(*)::int n from procurement_capture_bodies')).rows[0].n;
    assert.ok((await writeCapture(db,payload(99,'new body without parent run'))).error);
    assert.equal((await sql.query('select count(*)::int n from procurement_capture_bodies')).rows[0].n,count,'failed metadata insert rolls back new body');
    const before=await captureRows(db);
    await qualify(sql);await sql.query('select rewrite_procurement_capture_inline(false)');
    assert.deepEqual(await captureRows(db),before);
    assert.equal((await sql.query('select count(*)::int n from procurement_public_captures where content_base64 is not null')).rows[0].n,0);
    assert.equal((await writeCapture(db,payload(14,'abc'))).error,undefined,'RPC remains writable after direct insert closes');
    await assert.rejects(sql.exec(rollback),/reconstruction/);await sql.exec('rollback');
    await sql.query('select rewrite_procurement_capture_inline(true)');await sql.exec(rollback);
    assert.deepEqual((await captureRows(db)).filter(r=>r.run_id!==id(14)),before);
  }finally{await sql.close();}
});

test('backfill is bounded, replayable and fail-closed before cutover or inline removal',async()=>{
  const sql=await setup();try{
    for(const n of [10,11,12]){
      const p=payload(n);
      await sql.query('insert into procurement_public_captures(run_id,source_id,requested_url,final_url,content_type,content_sha256,content_base64) values($1,$2,$3,$4,$5,$6,$7)',Object.values(p));
    }
    await assert.rejects(sql.exec(cutover),/manifests/);await sql.exec('rollback');
    await assert.rejects(sql.query('select rewrite_procurement_capture_inline(false)'),/cutover/);
    const first=(await sql.query('select backfill_procurement_capture_bodies(null,1) r')).rows[0].r;
    assert.equal(first.scanned,1);assert.equal(first.changed,1);
    const replay=(await sql.query('select backfill_procurement_capture_bodies(null,1) r')).rows[0].r;
    assert.equal(replay.changed,0);
    await assert.rejects(qualify(sql),/backfill/);await sql.exec('rollback');
    await sql.query('select backfill_procurement_capture_bodies($1)',[first.last_run_id]);
    assert.equal((await sql.query('select count(*)::int n from procurement_capture_bodies')).rows[0].n,1);
    await sql.query('update procurement_public_captures set content_base64=$1 where run_id=$2',[Buffer.from('changed baseline').toString('base64'),id(10)]);
    await assert.rejects(sql.query('select backfill_procurement_capture_bodies()'),/baseline changed/);
    await qualify(sql);
    await assert.rejects(sql.query('select rewrite_procurement_capture_inline(false)'),/baseline changed/);
    assert.equal((await sql.query('select count(*)::int n from procurement_public_captures where content_base64 is null')).rows[0].n,0);
    await assert.rejects(sql.query('select backfill_procurement_capture_bodies(null,51)'),/bounds/);
  }finally{await sql.close();}
});

test('shared data and operator maintenance remain private; missing bodies fail explicitly',async()=>{
  const sql=await setup();try{
    for(const role of ['anon','authenticated','service_role']){
      const allowed=(await sql.query("select has_function_privilege($1,'backfill_procurement_capture_bodies(uuid,integer,integer)','EXECUTE') b,has_function_privilege($1,'rewrite_procurement_capture_inline(boolean,uuid,integer,integer)','EXECUTE') w",[role])).rows[0];
      assert.equal(allowed.b,false);assert.equal(allowed.w,false);
      if(role==='service_role')continue;
      await sql.exec('set role '+role);
      await assert.rejects(sql.query('select * from procurement_capture_reads'),/permission denied/);
      await assert.rejects(sql.query('select * from procurement_capture_bodies'),/permission denied/);
      await assert.rejects(sql.query('select store_procurement_capture($1)',[payload(10)]),/permission denied/);
      await sql.exec('reset role');
    }
    await sql.exec('set role service_role');
    await sql.query('select store_procurement_capture($1)',[payload(10)]);
    assert.equal((await sql.query('select content_base64 from procurement_capture_reads')).rows[0].content_base64,payload(10).content_base64);
    await assert.rejects(sql.query('delete from procurement_capture_bodies'),/permission denied/);
    await sql.exec('reset role');
    assert.throws(()=>requireCaptureBody({content_base64:null}),/unavailable/);
    assert.equal(requireCaptureBody(null),null);
  }finally{await sql.close();}
});

test('bounded rehearsal hashing preserves the canonical digest across pages and fails on missing bytes',async()=>{
  const sql=await setup();try{
    const db=sqlApi(sql),progress=[];
    for(let n=10;n<20;n++)assert.equal((await writeCapture(db,payload(n,'abc',{content_base64:n%2?'YWJj\n':'YWJj'}))).error,undefined);
    const expected=(await sql.query(`select encode(sha256(convert_to(string_agg(row_to_json(x)::text,E'\n' order by run_id),'UTF8')),'hex') as hash from
      (select run_id,source_id,requested_url,final_url,content_type,content_sha256,encode(sha256(convert_to(content_base64,'UTF8')),'hex') as encoded_sha256,retrieved_at from procurement_public_captures) x`)).rows[0].hash;
    assert.equal(await captureDigest(sql,'procurement_public_captures',{expectedCount:10,limit:3,maxBytes:9,onProgress:n=>progress.push(n)}),expected);
    assert.ok(progress.length>3);assert.equal(progress.at(-1),10);
    await qualify(sql);await sql.query('select rewrite_procurement_capture_inline(false)');
    assert.equal(await captureDigest(sql,'procurement_capture_reads',{expectedCount:10,limit:2,maxBytes:9}),expected);
    await assert.rejects(captureDigest(sql,'procurement_public_captures',{expectedCount:10}),/body unavailable/);
    await assert.rejects(captureDigest(sql,'procurement_capture_reads',{expectedCount:11}),/row count/);
  }finally{await sql.close();}
});
