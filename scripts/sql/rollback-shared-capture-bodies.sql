-- Stop shared-only writers, then reconstruct EVERY inline body in bounded
-- rewrite_procurement_capture_inline(true,...) transactions before this step.
begin;
do $$
begin
 if exists(select 1 from public.procurement_public_captures where content_base64 is null) then
  raise exception 'Complete exact inline reconstruction required before runtime rollback';end if;
end $$;
alter table public.procurement_public_captures alter column content_base64 set not null;
alter table public.procurement_public_captures alter column body_key drop not null;
create or replace function public.procurement_capture_inline_writes() returns boolean
 language sql immutable set search_path='' as $$select true$$;
grant insert on public.procurement_public_captures to service_role;
commit;
-- Keep shared rows, pointers and the hydrated projection for recovery and rolling compatibility.
