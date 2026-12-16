import {createHash} from 'node:crypto';

// Hash the original typed metadata and exact encoded-body identities without
// returning bodies or performing a single multi-GB aggregate query.
export async function captureDigest(sql,relation,{expectedCount,onProgress=()=>{},limit=50,maxBytes=16000000}={}) {
  if(!['procurement_public_captures','procurement_capture_reads'].includes(relation)||!Number.isInteger(limit)||limit<1||limit>50||
    !Number.isInteger(maxBytes)||maxBytes<1||maxBytes>16000000)throw Error('Invalid capture digest bounds');
  const hash=createHash('sha256');let cursor=null,verified=0;
  for(;;){
    const page=(await sql.query(`with candidates as materialized (
      select run_id,octet_length(content_base64) as bytes from ${relation}
      where $1::uuid is null or run_id>$1 order by run_id limit $2
    ),budget as (
      select run_id,sum(bytes) over(order by run_id) as total,row_number() over(order by run_id) as position from candidates
    ) select run_id,encoded_sha256,row_to_json(x)::text as canonical_row from (
      select c.run_id,c.source_id,c.requested_url,c.final_url,c.content_type,c.content_sha256,
        encode(sha256(convert_to(c.content_base64,'UTF8')),'hex') as encoded_sha256,c.retrieved_at
      from ${relation} c join budget b using(run_id) where b.total<=$3 or b.position=1
    ) x order by run_id`,[cursor,limit,maxBytes])).rows;
    if(!page.length)break;
    for(const row of page){
      if(!/^[a-f0-9]{64}$/.test(row.encoded_sha256??''))throw Error('Capture body unavailable during digest');
      if(verified)hash.update('\n');hash.update(row.canonical_row);verified++;cursor=row.run_id;
    }
    onProgress(verified);
  }
  if(expectedCount!==undefined&&verified!==expectedCount)throw Error('Capture digest row count differs');
  return hash.digest('hex');
}
