import test from 'node:test';
import assert from 'node:assert/strict';
import {captureArtifactStore} from '../scripts/lib/capture-artifacts.mjs';
import {sha} from '../scripts/lib/hosted-store.mjs';

const bytes=Buffer.from('Exact captured PDF fixture'),digest=sha(bytes),path='artifacts/'+digest;

function fixture({file,missing={status:404},saved,accepted=true,rpcError}={}) {
  const uploads=[],calls=[];
  const db={
    storage:{from:()=>({
      download:async()=>file?{data:new Blob([file])}:{error:missing},
      upload:async(key,value)=>{uploads.push({key,value});return {};},
    })},
    rpc(name,args) {
      calls.push({name,args});
      if(name==='read_procurement_capture_artifact')return {maybeSingle:async()=>({data:saved})};
      return Promise.resolve(rpcError?{error:rpcError}:{data:accepted});
    },
  };
  return {db,uploads,calls};
}

test('capture-backed staging keeps an existing path with zero file writes, or stores a legacy capture normally',async()=>{
  for(const accepted of [true,false]) {
    const {db,uploads,calls}=fixture({accepted});
    const artifacts=captureArtifactStore(db,'write');
    assert.equal(await artifacts.putCapture('run',bytes),path);
    assert.equal(uploads.length,accepted?0:1);
    assert.equal(calls[0].name,'register_procurement_capture_artifact');
    assert.equal(await artifacts.put({receipt:'remains a file'}),'artifacts/'+sha(Buffer.from('{"receipt":"remains a file"}')));
    assert.equal(uploads.length,accepted?1:2);
  }
  const uncertain=fixture({rpcError:{code:'PGRST000'}});
  await assert.rejects(captureArtifactStore(uncertain.db,'write').putCapture('run',bytes),/Database operation failed/);
  assert.equal(uncertain.uploads.length,0);
});

test('a missing file resolves to a verified alias while legacy and access errors retain their behavior',async()=>{
  const saved={content_base64:bytes.toString('base64'),decoded_bytes:bytes.length};
  for(const variant of [
    {file:bytes,queries:0},
    {missing:{status:400,statusCode:'404'},saved,queries:1},
    {missing:{status:404},queries:1,error:/unavailable/},
    {missing:{status:403,statusCode:'404'},saved,queries:0,error:/unavailable/},
    {missing:{status:400,statusCode:'404',code:'AccessDenied'},saved,queries:0,error:/unavailable/},
    {missing:{status:502},saved,queries:0,error:/unavailable/},
    {saved:{...saved,content_base64:null},queries:1,error:/hash changed/},
    {file:Buffer.from('corrupt'),saved,queries:0,error:/hash changed/},
  ]) {
    const {db,calls}=fixture(variant);
    const reader=captureArtifactStore(db,'read');
    assert.equal(reader.putCapture,undefined);
    if(variant.error)await assert.rejects(reader.get(path),variant.error);
    else assert.deepEqual(await reader.get(path),bytes);
    assert.equal(calls.length,variant.queries);
  }
});
