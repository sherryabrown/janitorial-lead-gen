-- Explicit operator release step, never a bulk migration or startup action.
-- Set LOCAL procurement.capture_release_sha256 and procurement.capture_backup_sha256
-- from the independently verified release/backup manifests in the same transaction.
begin;
do $$
begin
 if coalesce(current_setting('procurement.capture_release_sha256',true),'') !~ '^[a-f0-9]{64}$'
 or coalesce(current_setting('procurement.capture_backup_sha256',true),'') !~ '^[a-f0-9]{64}$' then
  raise exception 'Verified release and recoverable capture manifests required';end if;
 if exists(select 1 from public.procurement_public_captures c left join public.procurement_capture_bodies b
   on b.encoded_sha256=c.body_key and b.content_sha256=c.content_sha256 where c.body_key is null or b.encoded_sha256 is null) then
  raise exception 'Complete verified body backfill required';end if;
 if to_regclass('public.procurement_jobs') is not null then
  if exists(select 1 from public.procurement_jobs where state='running' and lease_until>now()) then raise exception 'Active worker lease prevents cutover';end if;
 end if;
end $$;
alter table public.procurement_public_captures alter column content_base64 drop not null;
alter table public.procurement_public_captures alter column body_key set not null;
create or replace function public.procurement_capture_inline_writes() returns boolean
 language sql immutable set search_path='' as $$select false$$;
-- Preserve existing non-insert metadata privileges; only superseded direct insertion closes.
revoke insert on public.procurement_public_captures from service_role;
commit;
-- Clear inline copies only with separately bounded rewrite_procurement_capture_inline(false,...) calls.
