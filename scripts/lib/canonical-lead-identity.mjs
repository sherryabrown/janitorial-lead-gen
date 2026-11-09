// Explicit policies only; this is not an arbitrary redirect/merge mechanism.
export const canonicalPolicies=Object.freeze(['county-ionwave-solicitation-v1','sam-solicitation-v1']);
export function redirectId(lead){
 if(!canonicalPolicies.includes(lead?.payload?.canonical_redirect?.policy))return null;
 const id=lead.payload.canonical_redirect.lead_id;
 if(typeof id!=='string'||!id.trim())throw Error('Canonical reporting identity requires reconciliation');
 return id;
}
export function canonicalTarget(leads,lead){
 const id=redirectId(lead);if(!id)return lead;
 const target=leads.find(l=>l.id===id);
 if(!target||target.source_id!==lead.source_id||target.payload?.canonical_redirect)throw Error('Canonical reporting identity requires reconciliation');
 return target;
}
