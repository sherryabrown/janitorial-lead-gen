import {hash} from './reviewed-batch.mjs';
import {same} from './sam-normalize.mjs';
import {redirectId} from './canonical-lead-identity.mjs';
import {samSolicitation,compatibleSamSolicitation,samIdentityMetadata,samIdentityPolicy} from './sam-solicitation-identity.mjs';
import {guardedDuplicateRepairSql,verifyCountyDuplicateRepair} from './county-duplicate-repair.mjs';
const protectedTables=['procurement_contacts','procurement_lead_links','procurement_intake_leads','procurement_request_leads','procurement_lead_notes','procurement_lead_note_edits','procurement_lead_stage_changes'];
export function planSamDuplicateRepair(before,{originalId,duplicateIds}){
 const ids=[originalId,...duplicateIds];
 if(ids.length<2||ids.length>21||new Set(ids).size!==ids.length||!ids.every(id=>/^[a-f0-9-]{36}$/i.test(id)))throw Error('Exact UUID repair identities required');
 for(const table of [...protectedTables,'procurement_versions','procurement_events','procurement_sources','procurement_leads'])if(!Array.isArray(before[table]))throw Error('Repair requires complete protected inventory: '+table);
 const original=before.procurement_leads.find(l=>l.id===originalId),aliases=duplicateIds.map(id=>before.procurement_leads.find(l=>l.id===id));
 if(!original||redirectId(original)||before.procurement_sources.find(s=>s.id===original.source_id)?.code!=='sam'||aliases.some(l=>!l||l.source_id!==original.source_id))throw Error('Exact same-source SAM cohort required');
 const proof=samSolicitation(original.payload);if(!proof)throw Error('Official SAM solicitation evidence required');
 for(const lead of before.procurement_leads.filter(l=>l.source_id===original.source_id&&!ids.includes(l.id))){
  if(lead.payload?.sam_notice_evidence?.record?.award)continue;
  if(String(lead.payload?.solicitation_id??lead.payload?.sam_notice_evidence?.record?.solicitationNumber??'').trim().toUpperCase()!==proof.solicitation)continue;
  const other=samSolicitation(lead.payload);
  if(!other||other.key===proof.key&&redirectId(lead)!==originalId)throw Error('Additional SAM solicitation duplicates outside reviewed cohort require review');
 }
 let metadata=samIdentityMetadata(original.payload.sam_solicitation_identity,proof);
 let latest=original.payload.sam_notice_evidence;
 const pending=[];
 for(const alias of aliases){
  const other=samSolicitation(alias.payload);compatibleSamSolicitation(proof,other);
  if(redirectId(alias)){
   if(redirectId(alias)!==originalId)throw Error('Different canonical target already recorded');
   continue;
  }
  if(alias.stage!=null&&alias.stage!=='new'||alias.owner_id!=null&&alias.owner_id!==original.owner_id||['notes','stage_reason','next_action','follow_up_on','estimated_annual_amount'].some(k=>alias[k]!=null&&alias[k]!=='')||before.procurement_lead_notes.some(n=>n.lead_id===alias.id)||before.procurement_lead_stage_changes.some(n=>n.lead_id===alias.id))throw Error('Duplicate has user sales data; resolve conflicts explicitly');
  metadata=samIdentityMetadata(metadata,other);
  if(Date.parse(other.record.postedDate)>Date.parse(latest.record.postedDate)||Date.parse(other.record.postedDate)===Date.parse(latest.record.postedDate)&&other.record.noticeId>latest.record.noticeId)latest=alias.payload.sam_notice_evidence;
  pending.push(alias);
 }
 const base={version:1,kind:'sam-duplicate-repair',policy:samIdentityPolicy,project_ref:before.project_ref,originalId,duplicateIds,
  identity_scope:before.procurement_leads.filter(l=>l.source_id===original.source_id).map(l=>({id:l.id,payload:l.payload}))};
 if(!pending.length)return {...base,records:[],protected:[],summary:{repaired:0,already_repaired:true}};
 // Preserve all raw aliases and FK/history rows. Only source payload metadata changes.
 const corrections=[...(original.payload.canonical_corrections??[]),...pending.map(l=>({policy:samIdentityPolicy,retired_id:l.id,external_id:l.external_id,reason:'Verified same SAM issuing office and solicitation',before_sha256:hash(l)}))];
 const records=[{id:originalId,before:original,payload:{...original.payload,sam_solicitation_identity:metadata,sam_notice_evidence:latest,canonical_corrections:corrections}},...aliases.map(alias=>({id:alias.id,before:alias,payload:redirectId(alias)?alias.payload:{...alias.payload,canonical_redirect:{policy:samIdentityPolicy,lead_id:originalId,reason:'Verified repeated SAM solicitation',original_sha256:hash(original),duplicate_sha256:hash(alias)}}}))];
 const scoped=(table,row)=>table==='procurement_lead_note_edits'?before.procurement_lead_notes.some(n=>ids.includes(n.lead_id)&&n.id===row.note_id):table==='procurement_lead_links'?ids.includes(row.from_lead)||ids.includes(row.to_lead):ids.includes(row.lead_id);
 return {...base,records,protected:protectedTables.map(table=>({table,rows:before[table].filter(r=>scoped(table,r))})),summary:{repaired:pending.length,preserved_fk_children:true,canonical_stage:original.stage,notice_count:metadata.notice_ids.length}};
}
export const samDuplicateRepairSql=(manifest,options)=>{
 if(manifest.kind!=='sam-duplicate-repair'||manifest.policy!==samIdentityPolicy)throw Error('Typed SAM duplicate repair required');
 return guardedDuplicateRepairSql(manifest,options);
};
export const verifySamDuplicateRepair=verifyCountyDuplicateRepair;
export function samDuplicateRollback(manifest,after){
 if(manifest.kind!=='sam-duplicate-repair')throw Error('Typed SAM repair required');
 const ids=manifest.records.map(r=>r.id);
 const records=manifest.records.map(r=>{
  const current=after.procurement_leads.find(l=>l.id===r.id);
  if(!current||!same(current.payload,r.payload)||Object.keys(r.before).some(k=>!['payload','updated_at','detected_change_at'].includes(k)&&!same(current[k],r.before[k])))throw Error('New source or sales work prevents snapshot rollback');
  return {...r,before:current,payload:r.before.payload};
 });
 for(const {table,rows}of manifest.protected){const current=after[table].filter(r=>table==='procurement_lead_note_edits'?after.procurement_lead_notes.some(n=>ids.includes(n.lead_id)&&n.id===r.note_id):table==='procurement_lead_links'?ids.includes(r.from_lead)||ids.includes(r.to_lead):ids.includes(r.lead_id));if(!same(current,rows))throw Error('New protected history prevents snapshot rollback');}
 return {...manifest,records,rollback:true};
}
