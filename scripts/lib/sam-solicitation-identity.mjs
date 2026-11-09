import {createHash} from 'node:crypto';
import {same} from './sam-normalize.mjs';
import {canonicalTarget} from './canonical-lead-identity.mjs';
export const samIdentityPolicy='sam-solicitation-v1';
const text=v=>typeof v==='string'?v.trim().toUpperCase():'';
const meaningful=v=>v&&!/^(N\/?A|NONE|TBD|UNKNOWN|NOT APPLICABLE|0+|[-.]+)$/.test(v);
const types=['Combined Synopsis/Solicitation','Solicitation','Presolicitation','Sources Sought'];
export function samSolicitation(payload){
 const record=payload?.sam_notice_evidence?.record;
 if(!record||record.award)return null;
 const office=text(record.fullParentPathCode),solicitation=text(record.solicitationNumber);
 if(!meaningful(office)||!meaningful(solicitation)||!record.noticeId||!types.includes(record.type)||
  !Number.isFinite(Date.parse(record.postedDate))||!Number.isFinite(Date.parse(record.responseDeadLine)))throw Error('SAM solicitation identity requires verified office, solicitation, type and dates');
 if(text(payload.solicitation_id)!==solicitation||text(payload.title)!==text(record.title)||
  payload.naics!=null&&String(payload.naics)!==String(record.naicsCode))throw Error('SAM solicitation payload conflicts with saved official evidence');
 return {version:1,policy:samIdentityPolicy,key:createHash('sha256').update(JSON.stringify([office,solicitation])).digest('hex'),office,solicitation,record};
}
export function compatibleSamSolicitation(a,b){
 if(!a||!b||a.key!==b.key)throw Error('SAM solicitation identity conflicts');
 const loc=r=>({state:r.placeOfPerformance?.state?.code,country:r.placeOfPerformance?.country?.code,zip:r.placeOfPerformance?.zip,city:r.placeOfPerformance?.city?.name});
 const aa=loc(a.record),bb=loc(b.record);
 if(a.record.type!==b.record.type||text(a.record.title)!==text(b.record.title)||
  a.record.naicsCode&&b.record.naicsCode&&String(a.record.naicsCode)!==String(b.record.naicsCode)||
  Date.parse(a.record.responseDeadLine)!==Date.parse(b.record.responseDeadLine)||
  Object.keys(aa).some(k=>aa[k]&&bb[k]&&text(aa[k])!==text(bb[k])))throw Error('SAM solicitation facts or procurement cycle require review');
 // Two competing versions of the same notice at one provider timestamp are not ordered evidence.
 if(a.record.noticeId===b.record.noticeId&&Date.parse(a.record.postedDate)===Date.parse(b.record.postedDate)&&!same(a.record,b.record))throw Error('Conflicting equal-date SAM notice evidence requires review');
}
export function resolveSamIdentity(snapshot,intake,prior=[]){
 const proof=samSolicitation(intake.payload);if(!proof)return null;
 const source=snapshot.procurement_sources.find(s=>s.id===intake.source_id);
 if(source?.code!=='sam')throw Error('SAM solicitation evidence has wrong source');
 const leads=[...snapshot.procurement_leads.map(l=>prior.find(p=>p.id===l.id)??l),...prior.filter(p=>!snapshot.procurement_leads.some(l=>l.id===p.id))];
 const roots=new Map();
 for(const lead of leads.filter(l=>l.source_id===intake.source_id)){
  const n=lead.payload?.sam_notice_evidence?.record;
  const exact=lead.external_id===(intake.payload.routed_capture?.record_identity??intake.external_id);
  if(n?.award&&!exact)continue;
  if(!exact&&text(n?.solicitationNumber??lead.payload?.solicitation_id)!==proof.solicitation)continue;
  // An absent office on a competing same-number legacy row is ambiguous, not a new lead.
  if(!n&&exact){
   if(lead.payload?.solicitation_id&&text(lead.payload.solicitation_id)!==proof.solicitation)throw Error('SAM solicitation identity conflicts');
   const target=canonicalTarget(leads,lead);roots.set(target.id,target);continue;
  }
  if(!text(n?.fullParentPathCode))throw Error('SAM solicitation identity requires reconciliation');
  if(!exact&&text(n.fullParentPathCode)!==proof.office)continue;
  const other=samSolicitation(lead.payload);compatibleSamSolicitation(proof,other);
  const target=canonicalTarget(leads,lead);compatibleSamSolicitation(proof,samSolicitation(target.payload));roots.set(target.id,target);
 }
 if(roots.size>1)throw Error('SAM solicitation identity requires reconciliation');
 return {proof,target:[...roots.values()][0]};
}
export function samIdentityMetadata(previous,proof){
 if(previous&&previous.key!==proof.key)throw Error('SAM solicitation identity changed');
 return {version:1,policy:samIdentityPolicy,key:proof.key,office:proof.office,solicitation:proof.solicitation,
  notice_ids:[...new Set([...(previous?.notice_ids??[]),proof.record.noticeId])].sort()};
}
