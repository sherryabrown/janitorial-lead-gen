-- Expand only: retain all inline bodies and existing capture grants.
begin;
create table public.procurement_capture_bodies (
 encoded_sha256 text primary key check(encoded_sha256 ~ '^[a-f0-9]{64}$'),
 content_sha256 text not null check(content_sha256 ~ '^[a-f0-9]{64}$'),
 content_base64 text not null check(length(content_base64) between 1 and 2666668),
 encoded_bytes integer generated always as (octet_length(content_base64)) stored,
 unique(encoded_sha256,content_sha256),
 check(encoded_sha256=encode(sha256(convert_to(content_base64,'UTF8')),'hex')),
 check(content_sha256=encode(sha256(decode(content_base64,'base64')),'hex'))
);
alter table public.procurement_capture_bodies enable row level security;
revoke all on public.procurement_capture_bodies from public,anon,authenticated,service_role;
grant select on public.procurement_capture_bodies to service_role;
alter table public.procurement_public_captures add column body_key text;
alter table public.procurement_public_captures add constraint procurement_capture_body_fk
 foreign key(body_key,content_sha256) references public.procurement_capture_bodies(encoded_sha256,content_sha256);

create view public.procurement_capture_reads with (security_invoker=true) as
 select c.run_id,c.source_id,c.requested_url,c.final_url,c.content_type,c.content_sha256,
  case when c.body_key is not null then b.content_base64 else c.content_base64 end as content_base64,c.retrieved_at
 from public.procurement_public_captures c left join public.procurement_capture_bodies b on b.encoded_sha256=c.body_key;
revoke all on public.procurement_capture_reads from public,anon,authenticated,service_role;
grant select on public.procurement_capture_reads to service_role;

-- Private release switch. Only the guarded operator cutover changes this definition.
create function public.procurement_capture_inline_writes() returns boolean
 language sql immutable set search_path='' as $$select true$$;
revoke all on function public.procurement_capture_inline_writes() from public,anon,authenticated,service_role;

create function public.store_procurement_capture(p_capture jsonb,p_ignore_existing boolean default false)
 returns void language plpgsql security definer set search_path='' as $$
declare k text; body text; decoded_hash text; legacy_body text; capture_run uuid; capture_source uuid; capture_time timestamptz;
 inserted_body integer;inserted_capture integer;
begin
 if p_ignore_existing is null or jsonb_typeof(p_capture) is distinct from 'object' then raise exception 'Capture object required';end if;
 body=p_capture->>'content_base64';decoded_hash=p_capture->>'content_sha256';
 if body is null or length(body) not between 1 and 2666668 or decoded_hash is null or decoded_hash !~ '^[a-f0-9]{64}$'
 or p_capture->>'run_id' is null or p_capture->>'source_id' is null or p_capture->>'content_type' is null
 or coalesce(p_capture->>'requested_url','') not like 'https://%' or coalesce(p_capture->>'final_url','') not like 'https://%'
 or (p_capture ? 'retrieved_at' and p_capture->>'retrieved_at' is null) then raise exception 'Invalid capture';end if;
 if encode(sha256(decode(body,'base64')),'hex')<>decoded_hash then raise exception 'Capture body hash mismatch';end if;
 capture_run=(p_capture->>'run_id')::uuid;capture_source=(p_capture->>'source_id')::uuid;
 capture_time=case when p_capture ? 'retrieved_at' then (p_capture->>'retrieved_at')::timestamptz else now() end;
 -- Keep run identity serial even when an ignore-existing call races an insert.
 perform pg_advisory_xact_lock(hashtextextended('procurement-capture:'||(p_capture->>'run_id'),0));
 if exists(select 1 from public.procurement_public_captures where run_id=capture_run) then
  if p_ignore_existing then return;end if;
  raise unique_violation using message='Capture run already exists';
 end if;
 k=encode(sha256(convert_to(body,'UTF8')),'hex');
 insert into public.procurement_capture_bodies(encoded_sha256,content_sha256,content_base64)
 values(k,decoded_hash,body) on conflict(encoded_sha256) do nothing;
 get diagnostics inserted_body=row_count;
 if not exists(select 1 from public.procurement_capture_bodies where encoded_sha256=k and content_sha256=decoded_hash
   and content_base64=body) then raise exception 'Shared body identity conflict';end if;
 legacy_body=case when public.procurement_capture_inline_writes() then body else null end;
 if p_ignore_existing then
  insert into public.procurement_public_captures(run_id,source_id,requested_url,final_url,content_type,content_sha256,content_base64,retrieved_at,body_key)
  values(capture_run,capture_source,p_capture->>'requested_url',p_capture->>'final_url',p_capture->>'content_type',decoded_hash,legacy_body,capture_time,k)
  on conflict(run_id) do nothing;
  get diagnostics inserted_capture=row_count;
  if inserted_capture=0 and inserted_body=1 then
   delete from public.procurement_capture_bodies b where b.encoded_sha256=k
    and not exists(select 1 from public.procurement_public_captures c where c.body_key=k);
  end if;
 else
  insert into public.procurement_public_captures(run_id,source_id,requested_url,final_url,content_type,content_sha256,content_base64,retrieved_at,body_key)
  values(capture_run,capture_source,p_capture->>'requested_url',p_capture->>'final_url',p_capture->>'content_type',decoded_hash,legacy_body,capture_time,k);
 end if;
end $$;
revoke all on function public.store_procurement_capture(jsonb,boolean) from public,anon,authenticated;
grant execute on function public.store_procurement_capture(jsonb,boolean) to service_role;

-- Explicit operator maintenance only. No service-role or browser invocation.
create function public.backfill_procurement_capture_bodies(p_after uuid default null,p_limit integer default 50,p_max_bytes integer default 16000000)
 returns jsonb language plpgsql security invoker set search_path='' as $$
declare c record;k text;used bigint:=0;scanned integer:=0;changed integer:=0;last_id uuid:=p_after;
begin
 if p_limit is null or p_limit not between 1 and 50 or p_max_bytes is null or p_max_bytes not between 2666668 and 16000000 then raise exception 'Invalid backfill bounds';end if;
 for c in select * from public.procurement_public_captures where p_after is null or run_id>p_after order by run_id limit p_limit for update loop
  if c.content_base64 is null then
   if c.body_key is null or not exists(select 1 from public.procurement_capture_bodies where encoded_sha256=c.body_key and content_sha256=c.content_sha256) then raise exception 'Capture body missing';end if;
  else
   if used+octet_length(c.content_base64)>p_max_bytes then exit;end if;
   used=used+octet_length(c.content_base64);k=encode(sha256(convert_to(c.content_base64,'UTF8')),'hex');
   if c.body_key is not null and c.body_key<>k then raise exception 'Capture baseline changed';end if;
   insert into public.procurement_capture_bodies(encoded_sha256,content_sha256,content_base64)
    values(k,c.content_sha256,c.content_base64) on conflict(encoded_sha256) do nothing;
   if not exists(select 1 from public.procurement_capture_bodies where encoded_sha256=k and content_sha256=c.content_sha256 and content_base64=c.content_base64) then raise exception 'Shared body identity conflict';end if;
   if c.body_key is null then update public.procurement_public_captures set body_key=k where run_id=c.run_id;changed=changed+1;end if;
  end if;
  scanned=scanned+1;last_id=c.run_id;
 end loop;
 return jsonb_build_object('last_run_id',last_id,'scanned',scanned,'changed',changed,'encoded_bytes',used);
end $$;
revoke all on function public.backfill_procurement_capture_bodies(uuid,integer,integer) from public,anon,authenticated,service_role;

-- Clear or reconstruct only exact verified copies, never capture metadata or shared rows.
create function public.rewrite_procurement_capture_inline(p_restore boolean,p_after uuid default null,p_limit integer default 50,p_max_bytes integer default 16000000)
 returns jsonb language plpgsql security invoker set search_path='' as $$
declare c record;used bigint:=0;scanned integer:=0;changed integer:=0;last_id uuid:=p_after;
begin
 if p_restore is null or p_limit is null or p_limit not between 1 and 50 or p_max_bytes is null or p_max_bytes not between 2666668 and 16000000 then raise exception 'Invalid rewrite bounds';end if;
 if not p_restore and public.procurement_capture_inline_writes() then raise exception 'Qualified shared-only cutover required';end if;
 for c in select m.*,b.content_base64 as shared_body from public.procurement_public_captures m
  left join public.procurement_capture_bodies b on b.encoded_sha256=m.body_key and b.content_sha256=m.content_sha256
  where p_after is null or m.run_id>p_after order by m.run_id limit p_limit for update of m loop
  if c.shared_body is null or encode(sha256(convert_to(c.shared_body,'UTF8')),'hex')<>c.body_key
   or encode(sha256(decode(c.shared_body,'base64')),'hex')<>c.content_sha256 then raise exception 'Verified shared copy required';end if;
  if used+octet_length(c.shared_body)>p_max_bytes then exit;end if;
  used=used+octet_length(c.shared_body);
  if c.content_base64 is not null and c.content_base64<>c.shared_body then raise exception 'Capture baseline changed';end if;
  if p_restore and c.content_base64 is null then update public.procurement_public_captures set content_base64=c.shared_body where run_id=c.run_id;changed=changed+1;
  elsif not p_restore and c.content_base64 is not null then update public.procurement_public_captures set content_base64=null where run_id=c.run_id;changed=changed+1;end if;
  scanned=scanned+1;last_id=c.run_id;
 end loop;
 return jsonb_build_object('last_run_id',last_id,'scanned',scanned,'changed',changed,'encoded_bytes',used);
end $$;
revoke all on function public.rewrite_procurement_capture_inline(boolean,uuid,integer,integer) from public,anon,authenticated,service_role;
commit;
