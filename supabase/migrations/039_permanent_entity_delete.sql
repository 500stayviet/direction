-- 039: 소유자 영구 삭제 + 최소 메타 삭제 로그
-- * 고객/매물/일정 원본 행은 물리 삭제(복구 불가). PII/payload 는 로그에 복사하지 않는다.
-- * 삭제는 permanent_delete_entity RPC 로만 가능 (소유자 검증·공유 중 차단·연결 일정 원자적 삭제·로그 기록).
-- * 클라이언트 직접 DELETE 는 막는다(005 의 *_delete_own 정책 제거). service_role/관리 경로는 영향 없음.
-- * 기존 soft-delete 행(deleted_at) 과 관리자 복원은 그대로 유지한다.

create table if not exists public.permanent_entity_delete_logs (
  id bigint generated always as identity primary key,
  entity_table text not null check (entity_table in ('customers', 'listed_properties', 'schedules')),
  entity_id text not null,
  -- 원본 소유자/삭제 주체: 계정 삭제로 로그가 사라지지 않도록 FK 를 걸지 않는다.
  owner_user_id uuid not null,
  deleted_by uuid not null,
  deleted_at timestamptz not null default now(),
  -- 고객 삭제 시 함께 삭제된 연결 일정이면 원인 고객 id (비PII)
  cascade_from_customer_id text
);

create index if not exists permanent_entity_delete_logs_deleted_at_idx
  on public.permanent_entity_delete_logs (deleted_at desc);
create index if not exists permanent_entity_delete_logs_owner_idx
  on public.permanent_entity_delete_logs (owner_user_id);

alter table public.permanent_entity_delete_logs enable row level security;
revoke all on public.permanent_entity_delete_logs from anon, authenticated;
-- 정책 없음 = anon/authenticated 접근 불가. service_role 만 서버(관리자 세션 검증 후)에서 조회.

-- 직접 DELETE 우회 차단 (검증·로그 누락 방지)
drop policy if exists "customers_delete_own" on public.customers;
drop policy if exists "listed_properties_delete_own" on public.listed_properties;
drop policy if exists "schedules_delete_own" on public.schedules;

-- 삭제된 키는 오래된 저장(upsert)이 되살리지 못하게 막는다(재삽입 방지).
create or replace function public.block_deleted_entity_reinsert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1 from public.permanent_entity_delete_logs l
    where l.entity_table = tg_table_name
      and l.owner_user_id = new.user_id
      and l.entity_id = new.id
  ) then
    raise exception 'entity was permanently deleted' using errcode = 'DE003';
  end if;
  return new;
end;
$$;

drop trigger if exists customers_block_deleted_reinsert on public.customers;
create trigger customers_block_deleted_reinsert
  before insert on public.customers
  for each row execute function public.block_deleted_entity_reinsert();
drop trigger if exists listed_properties_block_deleted_reinsert on public.listed_properties;
create trigger listed_properties_block_deleted_reinsert
  before insert on public.listed_properties
  for each row execute function public.block_deleted_entity_reinsert();
drop trigger if exists schedules_block_deleted_reinsert on public.schedules;
create trigger schedules_block_deleted_reinsert
  before insert on public.schedules
  for each row execute function public.block_deleted_entity_reinsert();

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
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_table not in ('customers', 'listed_properties', 'schedules') then
    raise exception 'invalid entity table' using errcode = '22023';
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

-- 삭제된(또는 삭제 중인) 고객을 참조하는 일정 저장 차단.
-- 고객 행에 FOR SHARE 를 잡아 삭제 트랜잭션(FOR UPDATE)과 직렬화한다.
create or replace function public.block_schedule_for_deleted_customer()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cid text := new.payload ->> 'customerId';
begin
  if v_cid is null or v_cid = '' then
    return new;
  end if;
  if tg_op = 'UPDATE' and (old.payload ->> 'customerId') is not distinct from v_cid then
    return new;
  end if;
  perform 1 from public.customers c
    where c.user_id = new.user_id and c.id = v_cid
    for share;
  if exists (
    select 1 from public.permanent_entity_delete_logs l
    where l.entity_table = 'customers'
      and l.entity_id = v_cid
      and l.owner_user_id = new.user_id
  ) then
    raise exception 'customer was permanently deleted' using errcode = 'DE005';
  end if;
  return new;
end;
$$;

drop trigger if exists schedules_block_deleted_customer on public.schedules;
create trigger schedules_block_deleted_customer
  before insert or update of payload on public.schedules
  for each row execute function public.block_schedule_for_deleted_customer();

revoke all on function public.permanent_delete_entity(text, text, text[]) from public, anon;
grant execute on function public.permanent_delete_entity(text, text, text[]) to authenticated;
