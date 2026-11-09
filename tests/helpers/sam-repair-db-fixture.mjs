import {samFixture,samId} from './sam-solicitation-fixture.mjs';
const tables=['procurement_sources','procurement_leads','procurement_contacts','procurement_lead_links','procurement_intake_items','procurement_intake_leads','procurement_request_leads','procurement_lead_notes','procurement_lead_note_edits','procurement_lead_stage_changes','procurement_versions','procurement_events','procurement_search_requests'];
export async function seedSamRepair(db){
 const f=samFixture(),ids=[samId(51),samId(52),samId(53)],actor=samId(90);
 await db.query('insert into auth.users(id) values($1)',[actor]);
 for(const s of f.snapshot.procurement_sources)await db.query("insert into procurement_sources(id,code,name,url,business_category)values($1,$2,'SAM fixture','https://sam.gov','other_public')",[s.id,s.code]);
 for(let n=0;n<3;n++)await db.query('insert into procurement_leads(id,source_id,external_id,payload,stage,stage_reason,notes)values($1,$2,$3,$4,$5,$6,$7)',[ids[n],samId(1),f.notices[n].noticeId,f.candidates[n].payload,n?'new':'not-interested',n?null:'Preserve original reason',n?null:'Preserve owner notes']);
 await db.query("insert into procurement_lead_notes(id,lead_id,body,created_by)values($1,$2,'Preserved note',$3)",[samId(91),ids[0],actor]);
 await db.query("insert into procurement_lead_note_edits(note_id,old_body,new_body,edited_by)values($1,'Before','Preserved note',$2)",[samId(91),actor]);
 return {f,ids,actor,snapshot:async()=>{const result={project_ref:f.snapshot.project_ref,captured_at:f.snapshot.captured_at};for(const t of tables)result[t]=(await db.query('select to_jsonb(t) row from '+t+' t order by id')).rows.map(r=>r.row);return result;}};
}
