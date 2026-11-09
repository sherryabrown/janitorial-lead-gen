begin;
-- Shared explicit one-level policies. Existing RLS and actor checks still apply.
create function public.procurement_canonical_lead_id(p_id uuid) returns uuid
language plpgsql stable security invoker set search_path='' as $$
declare l public.procurement_leads%rowtype; target public.procurement_leads%rowtype; identity text;
begin
 if auth.uid() is null and current_user not in ('postgres','service_role','supabase_admin','supabase_read_only_user') then raise exception 'Authentication required' using errcode='42501';end if;
 select * into l from public.procurement_leads where id=p_id;
 if not found then raise exception 'Procurement lead not found';end if;
 if coalesce(l.payload#>>'{canonical_redirect,policy}','') not in ('county-ionwave-solicitation-v1','sam-solicitation-v1') then return l.id;end if;
 identity=l.payload#>>'{canonical_redirect,lead_id}';
 if identity is null or identity !~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' then raise exception 'Canonical lead identity requires reconciliation';end if;
 select * into target from public.procurement_leads where id=identity::uuid;
 if not found or target.source_id is distinct from l.source_id or target.payload ? 'canonical_redirect' then raise exception 'Canonical lead identity requires reconciliation';end if;
 return target.id;
end $$;
revoke all on function public.procurement_canonical_lead_id(uuid) from public,anon;
grant execute on function public.procurement_canonical_lead_id(uuid) to authenticated,service_role;
create or replace function public.procurement_queue_page(p_filters jsonb default '{}'::jsonb, p_limit integer default 50, p_offset integer default 0)
returns jsonb language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare result jsonb; zone text := coalesce(p_filters->>'timezone','America/Chicago');
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_limit is null or p_offset is null or p_limit not between 1 and 100 or p_offset < 0 then raise exception 'Invalid page bounds'; end if;
  if not exists(select 1 from pg_timezone_names where name=zone) then raise exception 'Invalid timezone'; end if;
  with normalized as (
    select l.*, coalesce(l.payload,'{}'::jsonb) as facts,
      case when regexp_replace(lower(coalesce(l.stage,'new')),'[_\s]+','-','g') in ('interested','in-progress','in-review') then 'interested'
        when l.stage in ('hold','on_hold','on-hold','paused') then 'hold'
        when l.stage in ('not_interested','not-interested','not-a-fit','rejected') then 'not-interested'
        when l.stage in ('applied','submitted') then 'applied' when l.stage in ('won','awarded') then 'won'
        when l.stage in ('lost','closed-lost') then 'lost' when l.stage in ('withdrew','withdrawn') then 'withdrew' else 'new' end as queue_stage,
      case when lower(coalesce(l.bid_type,l.payload->>'bid_type','')) ~ 'historical|candidate' then 'unknown'
        when lower(coalesce(l.bid_type,l.payload->>'bid_type','')) like '%forecast%' then 'forecast'
        when lower(coalesce(l.bid_type,l.payload->>'bid_type','')) ~ 'opportunity|solicitation' then 'opportunity'
        when lower(coalesce(l.bid_type,l.payload->>'bid_type','')) ~ 'award|^contract$' then 'award' else 'unknown' end as queue_bid,
      case when lower(coalesce(l.business_category,l.payload->>'business_category','')) ~ 'school|university|education' then 'School'
        when lower(coalesce(l.business_category,l.payload->>'business_category','')) ~ 'medical|health|hospital|clinic' then 'Medical' else 'Government' end as queue_category
    from public.procurement_leads l
    where public.procurement_canonical_lead_id(l.id)=l.id
  ), dates as (
    select n.*,
      case when queue_bid='forecast' and coalesce(planned_advertisement_period,facts->>'planned_advertisement_period') ~ '^Q[1-4] (19[0-9]{2}|[2-9][0-9]{3})$'
        then make_date(right(coalesce(planned_advertisement_period,facts->>'planned_advertisement_period'),4)::integer,
          (substring(coalesce(planned_advertisement_period,facts->>'planned_advertisement_period') from 2 for 1)::integer-1)*3+1,1) end as forecast_from,
      coalesce(publication_date,procurement_parse_date(facts->>'published_date')) as pub_day,
      coalesce(contract_start_date,procurement_parse_date(facts->>'contract_start')) as start_day,
      coalesce(contract_current_end_date,procurement_parse_date(coalesce(facts->>'contract_end',facts->>'expires_at'))) as end_day,
      coalesce(contract_potential_end_date,procurement_parse_date(facts->>'ultimate_end')) as potential_day,
      coalesce((response_deadline at time zone zone)::date,
        case when coalesce(facts->>'deadline',facts->>'due_at') ~ '^\d{4}-\d{2}-\d{2}$'
          then procurement_parse_date(coalesce(facts->>'deadline',facts->>'due_at'))
          else (procurement_parse_deadline(coalesce(facts->>'deadline',facts->>'due_at')) at time zone zone)::date end) as due_day
    from normalized n
  ), applicable as (
    select d.*, case queue_bid when 'forecast' then coalesce(pub_day,start_day,forecast_from)
      when 'opportunity' then coalesce(due_day,end_day,potential_day,pub_day,start_day)
      when 'award' then coalesce(end_day,potential_day,pub_day,start_day) else coalesce(pub_day,due_day,end_day,potential_day,start_day) end as applicable_day,
      case when queue_bid='forecast' and pub_day is null and start_day is null and forecast_from is not null
        then (forecast_from + interval '3 months' - interval '1 day')::date
        else case queue_bid when 'forecast' then coalesce(pub_day,start_day)
          when 'opportunity' then coalesce(due_day,end_day,potential_day,pub_day,start_day)
          when 'award' then coalesce(end_day,potential_day,pub_day,start_day)
          else coalesce(pub_day,due_day,end_day,potential_day,start_day) end end as applicable_until
    from dates d
  ), filtered as (
    select a.* from applicable a
    where (coalesce(p_filters->>'status','open')=queue_stage
      or (coalesce(p_filters->>'status','open')='open' and queue_stage not in ('not-interested','won','lost','withdrew'))
      or (p_filters->>'status'='closed' and queue_stage in ('not-interested','won','lost','withdrew')))
    and (p_filters->>'status'<>'closed' or coalesce(p_filters->>'closedSubcategory','all')='all' or queue_stage=p_filters->>'closedSubcategory')
    and (coalesce(p_filters->>'category','All')='All' or queue_category=p_filters->>'category')
    and (coalesce(p_filters->>'bidType','All')='All' or queue_bid=p_filters->>'bidType')
    and (coalesce(trim(p_filters->>'query'),'')='' or strpos(lower(concat_ws(' ',title,agency,work_performance_city,work_performance_state,
      facts->>'title',facts->>'agency',facts->>'work_performance_locations',facts->'contacts'->0->>'name',facts->'contacts'->0->>'email',facts->'contacts'->0->>'phone')),lower(trim(p_filters->>'query')))>0)
    and (nullif(p_filters->>'dateFrom','') is null or applicable_until >= (p_filters->>'dateFrom')::date)
    and (nullif(p_filters->>'dateTo','') is null or applicable_day <= (p_filters->>'dateTo')::date)
    and ((nullif(p_filters->>'changedFrom','') is null and nullif(p_filters->>'changedTo','') is null) or exists (
      select 1 from (
        select a.created_at as at union all select a.updated_at
        union all select c.created_at from public.procurement_lead_stage_changes c where c.lead_id=a.id
        union all select n.created_at from public.procurement_lead_notes n where n.lead_id=a.id
        union all select n.updated_at from public.procurement_lead_notes n where n.lead_id=a.id
        union all select e.edited_at from public.procurement_lead_note_edits e join public.procurement_lead_notes n on n.id=e.note_id where n.lead_id=a.id
      ) activity where activity.at is not null
        and (nullif(p_filters->>'changedFrom','') is null or (activity.at at time zone zone)::date >= (p_filters->>'changedFrom')::date)
        and (nullif(p_filters->>'changedTo','') is null or (activity.at at time zone zone)::date <= (p_filters->>'changedTo')::date)
    ))
  ), page as (
    select * from filtered order by
      case when coalesce(p_filters->>'sortDirection','asc')='asc' then case p_filters->>'sortKey' when 'added' then extract(epoch from created_at) when 'updated' then extract(epoch from updated_at) else extract(epoch from applicable_day) end end asc nulls last,
      case when p_filters->>'sortDirection'='desc' then case p_filters->>'sortKey' when 'added' then extract(epoch from created_at) when 'updated' then extract(epoch from updated_at) else extract(epoch from applicable_day) end end desc nulls last,
      title asc nulls last, id asc
    limit p_limit offset p_offset
  )
  select jsonb_build_object(
    'total',(select count(*) from filtered),
    'counts',(select coalesce(jsonb_object_agg(queue_stage,n),'{}') from (select queue_stage,count(*) n from normalized group by queue_stage) counts),
    'rows',coalesce((select jsonb_agg((to_jsonb(p)-array['payload','facts','search_term_used','owner_id','created_by','updated_by','queue_stage','queue_bid','queue_category','pub_day','start_day','end_day','potential_day','due_day','applicable_day']) || jsonb_build_object('payload',jsonb_strip_nulls(jsonb_build_object(
      'title',facts->'title','agency',facts->'agency','source_url',facts->'source_url','bid_type',facts->'bid_type',
      'business_category',facts->'business_category','work_performance_locations',facts->'work_performance_locations',
      'contacts',jsonb_build_array(facts->'contacts'->0),'published_date',facts->'published_date',
      'planned_advertisement_period',facts->'planned_advertisement_period','deadline',facts->'deadline','due_at',facts->'due_at',
      'contract_start',facts->'contract_start','contract_end',facts->'contract_end','expires_at',facts->'expires_at','ultimate_end',facts->'ultimate_end',
      'next_action',facts->'next_action','status_note',facts->'status_note','verification_notes',facts->'verification_notes'
    )))) from page p),'[]'::jsonb)
  ) into result;
  return result;
end $$;
revoke all on function public.procurement_queue_page(jsonb,integer,integer) from public, anon;
grant execute on function public.procurement_queue_page(jsonb,integer,integer) to authenticated;
grant execute on function public.procurement_parse_date(text),public.procurement_parse_deadline(text) to authenticated;

create or replace function public.procurement_saved_run_members(p_trigger uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare members jsonb;
begin
 if exists(select 1 from public.procurement_run_result_members m
  join public.procurement_leads l on l.id=m.lead_id
  left join public.procurement_leads target on target.id=case when l.payload#>>'{canonical_redirect,lead_id}' ~* '^[a-f0-9-]{36}$' then (l.payload#>>'{canonical_redirect,lead_id}')::uuid end
  where m.trigger_id=p_trigger and l.payload#>>'{canonical_redirect,policy}' in ('county-ionwave-solicitation-v1','sam-solicitation-v1')
   and (target.id is null or target.source_id is distinct from l.source_id or target.payload ? 'canonical_redirect')) then
  raise exception 'Canonical reporting identity requires reconciliation';
 end if;
 with identities as (
  select m.*,case when l.payload#>>'{canonical_redirect,policy}' in ('county-ionwave-solicitation-v1','sam-solicitation-v1') then (l.payload#>>'{canonical_redirect,lead_id}')::uuid else m.lead_id end canonical_id
  from public.procurement_run_result_members m left join public.procurement_leads l on l.id=m.lead_id where m.trigger_id=p_trigger
 ), grouped as (
  select canonical_id,max(case outcome when 'added' then 2 when 'updated' then 1 else 0 end) outcome,bool_or(historical) historical,
   array(select distinct cat from identities sub cross join unnest(sub.categories) cat where sub.canonical_id=i.canonical_id order by cat) categories,
   array(select distinct alias from identities sub cross join unnest(sub.canonical_aliases||case when sub.lead_id<>sub.canonical_id then array[sub.lead_id] else '{}'::uuid[] end) alias where sub.canonical_id=i.canonical_id order by alias) aliases
  from identities i group by canonical_id
 ) select coalesce(jsonb_agg(jsonb_build_object('id',canonical_id,'outcome',case outcome when 2 then 'added' when 1 then 'updated' else 'unchanged' end,'categories',categories,'historical',historical)
   ||case when cardinality(aliases)>0 then jsonb_build_object('canonical_aliases',aliases) else '{}' end order by canonical_id),'[]') into members from grouped;
 return members;
end $$;


CREATE OR REPLACE FUNCTION public.update_procurement_lead_stage(p_lead_id uuid, p_new_stage text, p_reason_code text DEFAULT NULL::text, p_reason_note text DEFAULT NULL::text)
 RETURNS procurement_leads
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  r public.procurement_leads;
  old_stage text;
  old_reason text;
  new_stage text := lower(replace(trim(coalesce(p_new_stage, '')), '_', '-'));
  new_reason_note text := nullif(trim(coalesce(p_reason_note, '')), '');
  stored_reason text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  p_lead_id := public.procurement_canonical_lead_id(p_lead_id);
  if new_stage not in ('new','interested','applied','hold','won','lost','not-interested','withdrew') then raise exception 'Invalid procurement stage'; end if;
  if new_stage in ('lost','not-interested','withdrew') and nullif(trim(coalesce(p_reason_code, '')), '') is null then raise exception 'A reason is required'; end if;
  if p_reason_code = 'Other' and new_reason_note is null then raise exception 'Other requires a reason detail'; end if;
  if new_stage not in ('lost','not-interested','withdrew') then
    p_reason_code := null;
    new_reason_note := null;
  end if;
  stored_reason := case when p_reason_code = 'Other' then new_reason_note else p_reason_code end;

  select * into r from public.procurement_leads where id = p_lead_id for update;
  if not found then raise exception 'Procurement lead not found'; end if;
  old_stage := r.stage;
  old_reason := r.stage_reason;
  update public.procurement_leads set stage = new_stage, stage_reason = stored_reason, updated_at = now() where id = p_lead_id returning * into r;
  if old_stage is distinct from new_stage or old_reason is distinct from stored_reason then
    insert into public.procurement_lead_stage_changes(lead_id, from_status, to_status, from_reason, to_reason, reason_code, reason_note, changed_by)
    values(p_lead_id, old_stage, new_stage, old_reason, stored_reason, p_reason_code, new_reason_note, auth.uid());
  end if;
  return r;
end;
$function$;
CREATE OR REPLACE FUNCTION public.bulk_update_procurement_lead_stage(p_lead_ids uuid[], p_new_stage text, p_reason_code text DEFAULT NULL::text, p_reason_note text DEFAULT NULL::text)
 RETURNS SETOF procurement_leads
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  lead_row public.procurement_leads;
  updated_row public.procurement_leads;
  found_count integer;
  new_stage text := lower(replace(trim(coalesce(p_new_stage, '')), '_', '-'));
  new_reason_note text := nullif(trim(coalesce(p_reason_note, '')), '');
  stored_reason text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  -- Preserve duplicate-input validation; collapse only distinct IDs resolving to one lead.
  if p_lead_ids is not null and cardinality(p_lead_ids)=(select count(distinct x) from unnest(p_lead_ids)x) then select array_agg(distinct public.procurement_canonical_lead_id(x)) into p_lead_ids from unnest(p_lead_ids)x;end if;
  if p_lead_ids is null or cardinality(p_lead_ids) = 0 or array_position(p_lead_ids, null) is not null then raise exception 'At least one valid procurement lead is required'; end if;
  if cardinality(p_lead_ids) <> (select count(distinct id) from unnest(p_lead_ids) as id) then raise exception 'Duplicate procurement lead ids are not allowed'; end if;
  if new_stage not in ('new','interested','applied','hold','won','lost','not-interested','withdrew') then raise exception 'Invalid procurement stage'; end if;
  if new_stage in ('lost','not-interested','withdrew') and nullif(trim(coalesce(p_reason_code, '')), '') is null then raise exception 'A reason is required'; end if;
  if p_reason_code = 'Other' and new_reason_note is null then raise exception 'Other requires a reason detail'; end if;
  if new_stage not in ('lost','not-interested','withdrew') then
    p_reason_code := null;
    new_reason_note := null;
  end if;
  stored_reason := case when p_reason_code = 'Other' then new_reason_note else p_reason_code end;
  select count(*) into found_count from public.procurement_leads where id = any(p_lead_ids);
  if found_count <> cardinality(p_lead_ids) then raise exception 'One or more procurement leads were not found'; end if;

  for lead_row in select * from public.procurement_leads where id = any(p_lead_ids) order by id for update loop
    if lead_row.stage is distinct from new_stage or lead_row.stage_reason is distinct from stored_reason then
      update public.procurement_leads set stage = new_stage, stage_reason = stored_reason, updated_at = now() where id = lead_row.id returning * into updated_row;
      insert into public.procurement_lead_stage_changes(lead_id, from_status, to_status, from_reason, to_reason, reason_code, reason_note, changed_by)
      values(lead_row.id, lead_row.stage, new_stage, lead_row.stage_reason, stored_reason, p_reason_code, new_reason_note, auth.uid());
      return next updated_row;
    end if;
  end loop;
end;
$function$;
CREATE OR REPLACE FUNCTION public.create_lead_note(p_lead_id uuid, p_body text)
 RETURNS procurement_lead_notes
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  r public.procurement_lead_notes;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  p_lead_id := public.procurement_canonical_lead_id(p_lead_id);
  if nullif(trim(p_body), '') is null then raise exception 'Note cannot be blank'; end if;
  insert into public.procurement_lead_notes(lead_id, body, created_by)
  values(p_lead_id, trim(p_body), auth.uid())
  returning * into r;
  return r;
end;
$function$;
notify pgrst,'reload schema';
commit;
