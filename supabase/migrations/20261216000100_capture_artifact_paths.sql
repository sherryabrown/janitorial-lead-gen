-- Pin explicitly registered artifact paths to an independently retained capture body.
begin;
create table public.procurement_capture_artifacts (
  content_sha256 text primary key,
  body_key text not null,
  decoded_bytes integer not null check (decoded_bytes between 1 and 2000001),
  foreign key (body_key,content_sha256)
    references public.procurement_capture_bodies(encoded_sha256,content_sha256)
);
alter table public.procurement_capture_artifacts enable row level security;
revoke all on public.procurement_capture_artifacts from public,anon,authenticated,service_role;

create function public.register_procurement_capture_artifact(p_run_id uuid,p_digest text,p_decoded_bytes integer)
returns boolean language plpgsql security definer set search_path='' as $$
declare saved_key text;
begin
  select c.body_key into saved_key
  from public.procurement_public_captures c
  join public.procurement_capture_bodies b
    on b.encoded_sha256=c.body_key and b.content_sha256=c.content_sha256
  where c.run_id=p_run_id and c.content_sha256=p_digest
    and octet_length(decode(b.content_base64,'base64'))=p_decoded_bytes;
  if not found then return false; end if;

  insert into public.procurement_capture_artifacts(content_sha256,body_key,decoded_bytes)
    values(p_digest,saved_key,p_decoded_bytes)
    on conflict(content_sha256) do nothing;
  if not exists (
    select 1 from public.procurement_capture_artifacts a
    where a.content_sha256=p_digest and a.decoded_bytes=p_decoded_bytes
  ) then raise exception 'Conflicting capture artifact identity'; end if;
  return true;
end;
$$;

create function public.read_procurement_capture_artifact(p_digest text)
returns table(content_base64 text, decoded_bytes integer)
language sql stable security definer set search_path='' as $$
  select b.content_base64,a.decoded_bytes
  from public.procurement_capture_artifacts a
  left join public.procurement_capture_bodies b
    on b.encoded_sha256=a.body_key and b.content_sha256=a.content_sha256
  where a.content_sha256=p_digest;
$$;

create function public.store_procurement_capture_with_artifact(p_capture jsonb,p_decoded_bytes integer)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform public.store_procurement_capture(p_capture,false);
  if not public.register_procurement_capture_artifact(
    (p_capture->>'run_id')::uuid,p_capture->>'content_sha256',p_decoded_bytes
  ) then raise exception 'Capture artifact identity could not be verified'; end if;
end;
$$;

revoke all on function public.register_procurement_capture_artifact(uuid,text,integer),
  public.read_procurement_capture_artifact(text),public.store_procurement_capture_with_artifact(jsonb,integer)
  from public,anon,authenticated,service_role;
grant execute on function public.register_procurement_capture_artifact(uuid,text,integer),
  public.read_procurement_capture_artifact(text),public.store_procurement_capture_with_artifact(jsonb,integer)
  to service_role;
commit;
