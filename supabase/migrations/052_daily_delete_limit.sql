-- 052: 고객·매물 영구 삭제 하루 3건 제한(각각). 일정 삭제는 제한 없음.
-- * 039 의 permanent_delete_entity 를 같은 서명으로 다시 정의한다(한도 확인만 추가).
-- * 기준: 삭제 로그(permanent_entity_delete_logs)의 오늘(Asia/Seoul) 본인 삭제 건수. 고객 삭제에 딸려 지워진 일정은 세지 않는다.
-- * 한도를 넘으면 DE006 'daily delete limit reached'.

create or replace function public.permanent_delete_entity(
  p_table text,
  p_id text,
  -- 고객 삭제 시 사용자가 확인한 연결 본인 일정 id 목록. 집합이 다르면 삭제하지 않고 재확인을 요구한다.
  p_expected_linked_ids text[] default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_shared boolean;
  v_count integer := 0;
  v_sid text;
  v_found boolean;
  v_linked text[];
  v_today_count integer;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_table not in ('customers', 'listed_properties', 'schedules') then
    raise exception 'invalid entity table' using errcode = '22023';
  end if;

  -- 하루 삭제 한도: 고객·매물 각각 3건(한국 시간 기준 오늘). 일정은 제한하지 않는다.
  if p_table in ('customers', 'listed_properties') then
    select count(*) into v_today_count
      from public.permanent_entity_delete_logs l
      where l.deleted_by = v_uid
        and l.entity_table = p_table
        and l.deleted_at >= (date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul');
    if v_today_count >= 3 then
      raise exception 'daily delete limit reached' using errcode = 'DE006';
    end if;
  end if;

  -- 소유자 행만 잠그고 확인 (타인/미존재 구분 없이 동일 메시지)
  if p_table = 'customers' then
    select (workspace_shared is true or network_shared is true), true
      into v_shared, v_found
      from public.customers
      where user_id = v_uid and id = p_id and deleted_at is null
      for update;
  elsif p_table = 'listed_properties' then
    select (workspace_shared is true or network_shared is true), true
      into v_shared, v_found
      from public.listed_properties
      where user_id = v_uid and id = p_id and deleted_at is null
      for update;
  else
    select (workspace_shared is true), true
      into v_shared, v_found
      from public.schedules
      where user_id = v_uid and id = p_id and deleted_at is null
      for update;
  end if;

  if not coalesce(v_found, false) then
    raise exception 'entity not found or not owned' using errcode = 'P0002';
  end if;
  if v_shared then
    raise exception 'entity is shared' using errcode = 'P0001';
  end if;

  if p_table = 'customers' then
    -- 연결된 본인 일정을 모두 잠근 뒤 상태를 확인한다(검사~삭제 사이 공유 전환 방지).
    select coalesce(array_agg(s.id order by s.id), '{}')
      into v_linked
      from (
        select id from public.schedules
        where user_id = v_uid
          and deleted_at is null
          and payload ->> 'customerId' = p_id
        order by id
        for update
      ) s;

    if exists (
      select 1 from public.schedules s
      where s.user_id = v_uid
        and s.id = any (v_linked)
        and s.workspace_shared is true
    ) then
      raise exception 'linked schedule is shared' using errcode = 'P0001';
    end if;

    -- 확인 목록 없이 고객을 삭제하면 사용자가 확인하지 않은 일정까지 지워지므로 필수
    if p_expected_linked_ids is null then
      raise exception 'linked schedules changed' using errcode = 'DE004';
    end if;
    if (
         select coalesce(array_agg(x order by x), '{}') from unnest(p_expected_linked_ids) x
       ) is distinct from v_linked then
      raise exception 'linked schedules changed' using errcode = 'DE004';
    end if;

    foreach v_sid in array v_linked
    loop
      delete from public.schedules where user_id = v_uid and id = v_sid;
      insert into public.permanent_entity_delete_logs
        (entity_table, entity_id, owner_user_id, deleted_by, cascade_from_customer_id)
        values ('schedules', v_sid, v_uid, v_uid, p_id);
      v_count := v_count + 1;
    end loop;

    delete from public.customers where user_id = v_uid and id = p_id;
  elsif p_table = 'listed_properties' then
    delete from public.listed_properties where user_id = v_uid and id = p_id;
  else
    delete from public.schedules where user_id = v_uid and id = p_id;
  end if;

  insert into public.permanent_entity_delete_logs
    (entity_table, entity_id, owner_user_id, deleted_by)
    values (p_table, p_id, v_uid, v_uid);

  return v_count + 1;
end;
$$;

revoke all on function public.permanent_delete_entity(text, text, text[]) from public, anon;
grant execute on function public.permanent_delete_entity(text, text, text[]) to authenticated;
