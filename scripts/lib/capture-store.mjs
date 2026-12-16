import {checked,rows} from './hosted-store.mjs';

// The projection intentionally excludes the physical shared-body pointer.
export const captureReadRelation='procurement_capture_reads';
export const captureColumns='run_id,source_id,requested_url,final_url,content_type,content_sha256,content_base64,retrieved_at';
export function requireCaptureBody(capture) {
  if(capture!==null && (typeof capture?.content_base64!=='string'||!capture.content_base64.length))
    throw new Error('Saved capture body unavailable; reconcile evidence before continuing');
  return capture;
}
export async function captureRows(db,filter=q=>q,columns=captureColumns,options={}) {
  const captures=await rows(db,captureReadRelation,filter,columns==='*'?captureColumns:columns,{order:'run_id',...options});
  if(columns==='*'||columns.split(',').includes('content_base64'))captures.forEach(requireCaptureBody);
  return captures;
}
export async function captureRow(db,runId,{required=false}={}) {
  const query=db.from(captureReadRelation).select(captureColumns).eq('run_id',runId);
  return requireCaptureBody(checked(await (required?query.single():query.maybeSingle())));
}
// Return the normal Supabase response so each collector keeps its error/reconciliation contract.
export function writeCapture(db,capture,{ignoreExisting=false}={}) {
  return db.rpc('store_procurement_capture',{p_capture:capture,p_ignore_existing:ignoreExisting});
}
