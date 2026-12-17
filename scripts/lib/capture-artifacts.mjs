import {artifactStore,checked,MissingArtifact,sha} from './hosted-store.mjs';

export function captureArtifactStore(db,mode='off') {
  const storage=artifactStore(db);
  if(mode==='off')return storage;
  if(!['read','write'].includes(mode))throw Error('Invalid capture artifact mode');
  const reader={
    put:bytes=>storage.put(bytes),
    async get(path) {
      try { return await storage.get(path); }
      catch(error) {
        if(!(error instanceof MissingArtifact))throw error;
        const digest=path.slice(10);
        const saved=checked(await db.rpc('read_procurement_capture_artifact',{p_digest:digest}).maybeSingle());
        if(!saved)throw error;
        const bytes=Buffer.from(saved.content_base64??'','base64');
        if(!bytes.length||bytes.length!==saved.decoded_bytes||sha(bytes)!==digest)
          throw Error('Private artifact hash changed');
        return bytes;
      }
    },
  };
  if(mode==='read')return reader;
  return {
    ...reader,
    async putCapture(runId,bytes) {
      const digest=sha(bytes);
      const accepted=checked(await db.rpc('register_procurement_capture_artifact',{
        p_run_id:runId,p_digest:digest,p_decoded_bytes:bytes.length,
      }));
      if(accepted===true)return `artifacts/${digest}`;
      if(accepted===false)return storage.put(bytes);
      throw Error('Private capture artifact outcome uncertain');
    },
    async saveCapture(capture,bytes) {
      if(sha(bytes)!==capture.content_sha256||bytes.toString('base64')!==capture.content_base64)
        throw Error('Discovery capture bytes differ from the saved artifact');
      checked(await db.rpc('store_procurement_capture_with_artifact',{p_capture:capture,p_decoded_bytes:bytes.length}));
    },
  };
}
