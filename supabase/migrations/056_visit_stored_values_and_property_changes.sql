-- 056: 지나지 않은 방문일정의 매물 저장값을 원본과 맞추고, 매물 변경 기록을 남긴다 (PLAN V3)
-- 정책: 원본이 기준. 지난 일정(방문 시간 경과·완료)은 당시 값을 그대로 둔다.

-- 1) 저장값을 갱신해도 되는 일정인가: 방문일정이고 아직 지나지 않음(한국 시각)
create or replace function public.visit_schedule_open(p jsonb)
returns boolean language sql stable set search_path = public as $$
  select coalesce(p ->> 'scheduleKind', 'visit') = 'visit'
     and coalesce(p ->> 'visitCompleted', 'false') <> 'true'
     and not (
       coalesce(p ->> 'visitDate', '') ~ '^\d{4}-\d{2}-\d{2}$'
       and (
         p ->> 'visitDate' < to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM-DD')
         or (
           p ->> 'visitDate' = to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM-DD')
           and coalesce(p ->> 'visitTime', '') ~ '^\d{2}:\d{2}$'
           and p ->> 'visitTime' < to_char(now() at time zone 'Asia/Seoul', 'HH24:MI')
         )
       )
     )
$$;

-- 2) 일정 주인이 볼 수 있는 원본이 있는 칸만 원본 값으로 바꾼다.
--    삭제·공유 해제·팀 탈퇴로 볼 수 없는 원본은 저장값을 그대로 둔다(새 값이 새지 않는다).
create or replace function public.refresh_visit_slots(p jsonb, p_owner uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_slot jsonb;
  v_next jsonb;
  v_slots jsonb := '[]'::jsonb;
  v_moved int[] := '{}';
  v_index int := 0;
  l public.listed_properties%rowtype;
begin
  if jsonb_typeof(p -> 'properties') is distinct from 'array' then
    return p;
  end if;
  for v_slot in select value from jsonb_array_elements(p -> 'properties') loop
    v_next := v_slot;
    if coalesce(v_slot ->> 'listedFromId', '') <> '' and coalesce(v_slot ->> 'visitExternalId', '') = '' then
      select * into l from public.listed_properties x
       where x.id = v_slot ->> 'listedFromId'
         and x.deleted_at is null
         and (x.user_id = p_owner or (
               x.workspace_shared and x.workspace_id is not null and exists (
                 select 1 from public.workspace_members m
                  where m.workspace_id = x.workspace_id and m.user_id = p_owner)))
       order by (x.user_id = p_owner) desc
       limit 1;
      if found then
        -- 앱의 applyListedToProperty 와 같은 규칙: 원본 값 + 일정에만 있는 값
        v_next := (l.payload - array['id', 'createdAt', 'updatedAt', 'contractCompleted', 'arriveTime',
                                     'listedFromId', 'visitManualTime', 'visitContactPhone', 'visitLandlordPhone'])
          || jsonb_strip_nulls(jsonb_build_object(
               'createdBy', l.created_by, 'createdByName', nullif(l.created_by_name, ''),
               'workspaceId', l.workspace_id, 'workspaceShared', l.workspace_shared,
               'networkShared', l.network_shared, 'ownerUserId', l.user_id,
               'workspaceShareGeneration', l.workspace_share_generation))
          || coalesce((select jsonb_object_agg(k, v_slot -> k)
                         from unnest(array['id', 'arriveTime', 'listedFromId', 'visitManualTime',
                                           'visitContactPhone', 'visitLandlordPhone']) k
                        where v_slot ? k), '{}'::jsonb);
        if coalesce(v_next ->> 'address', '') <> coalesce(v_slot ->> 'address', '') then
          v_moved := v_moved || v_index;
        end if;
      end if;
    end if;
    v_slots := v_slots || jsonb_build_array(v_next);
    v_index := v_index + 1;
  end loop;

  p := jsonb_set(p, '{properties}', v_slots);
  -- 주소가 바뀐 칸을 지나는 이동 거리·시간은 더 이상 맞지 않는다
  if cardinality(v_moved) > 0 and jsonb_typeof(p -> 'routeSummary') = 'array' then
    p := jsonb_set(p, '{routeSummary}', coalesce((
      select jsonb_agg(r) from jsonb_array_elements(p -> 'routeSummary') r
       where not coalesce((r ->> 'fromIndex')::int = any (v_moved), false)
         and not coalesce((r ->> 'toIndex')::int = any (v_moved), false)), '[]'::jsonb));
  end if;
  return p;
end;
$$;

revoke all on function public.refresh_visit_slots(jsonb, uuid) from public, anon, authenticated;

-- 3) 일정을 저장할 때: 옛 화면이 들고 있던 값이 되살아나지 않게 원본 값을 다시 입힌다.
--    판정은 바꾸기 전 상태로 한다(완료하는 순간의 값이 당시 값으로 남는다). payload.updatedAt 은 건드리지 않는다.
create or replace function public.schedules_refresh_visit_slots()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_open boolean;
begin
  if tg_op = 'UPDATE' then
    v_open := public.visit_schedule_open(old.payload) and coalesce(new.payload ->> 'scheduleKind', 'visit') = 'visit';
  else
    v_open := public.visit_schedule_open(new.payload);
  end if;
  if v_open and new.deleted_at is null then
    new.payload := public.refresh_visit_slots(new.payload, new.user_id);
  end if;
  return new;
end;
$$;

drop trigger if exists schedules_refresh_visit_slots on public.schedules;
create trigger schedules_refresh_visit_slots
  before insert or update of payload on public.schedules
  for each row execute function public.schedules_refresh_visit_slots();

create index if not exists schedules_payload_properties_idx
  on public.schedules using gin ((payload -> 'properties') jsonb_path_ops);

-- 4) 매물 변경 기록. 정책이 없어 서버(service_role)만 읽는다. 앱 표시(V6)에서 공개 범위를 정한다.
create table if not exists public.listed_property_changes (
  id bigint generated always as identity primary key,
  owner_user_id uuid not null references auth.users (id) on delete cascade,
  property_id text not null,
  changed_by uuid references auth.users (id) on delete set null,
  changed_at timestamptz not null default now(),
  changes jsonb not null
);
create index if not exists listed_property_changes_property_idx
  on public.listed_property_changes (owner_user_id, property_id, changed_at desc);
alter table public.listed_property_changes enable row level security;
revoke all on public.listed_property_changes from anon, authenticated;

-- 5) 매물이 바뀌면: 기록을 남기고, 지나지 않은 방문일정의 저장값을 갱신한다
create or replace function public.listed_properties_after_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_changes jsonb;
  s record;
begin
  -- 빈 값끼리(없음·""·[])는 같은 것으로 본다. 비밀번호·메모는 값 없이 바뀐 사실만 남긴다.
  select jsonb_object_agg(k, case when k in ('floorPassword', 'roomPassword', 'notes')
           then jsonb_build_object('hidden', true)
           else jsonb_build_object('from', old.payload -> k, 'to', new.payload -> k) end)
    into v_changes
    from (select jsonb_object_keys(old.payload || new.payload) as k) keys
   where k <> all (array['id', 'createdAt', 'updatedAt', 'createdBy', 'createdByName', 'ownerUserId', 'arriveTime',
                         'workspaceId', 'workspaceShared', 'networkShared', 'workspaceShareGeneration'])
     and nullif(nullif(coalesce(old.payload -> k, 'null'::jsonb), '""'::jsonb), '[]'::jsonb)
         is distinct from nullif(nullif(coalesce(new.payload -> k, 'null'::jsonb), '""'::jsonb), '[]'::jsonb);

  if v_changes is null then
    return new;
  end if;

  insert into public.listed_property_changes (owner_user_id, property_id, changed_by, changes)
  values (new.user_id, new.id, auth.uid(), v_changes);

  for s in
    select user_id, id from public.schedules
     where deleted_at is null
       and payload -> 'properties' @> jsonb_build_array(jsonb_build_object('listedFromId', new.id))
       and public.visit_schedule_open(payload)
  loop
    begin
      -- 값은 일정의 before 트리거가 채운다. 일정 하나가 실패해도 매물 저장은 막지 않는다.
      update public.schedules set payload = payload where user_id = s.user_id and id = s.id;
    exception when others then
      raise warning 'visit slot refresh skipped for schedule %: %', s.id, sqlerrm;
    end;
  end loop;
  return new;
end;
$$;

drop trigger if exists listed_properties_after_change on public.listed_properties;
create trigger listed_properties_after_change
  after update of payload on public.listed_properties
  for each row execute function public.listed_properties_after_change();

-- 매물을 영구 삭제하면 그 매물의 변경 기록도 지운다
create or replace function public.listed_properties_purge_changes()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.listed_property_changes where owner_user_id = old.user_id and property_id = old.id;
  return old;
end;
$$;

drop trigger if exists listed_properties_purge_changes on public.listed_properties;
create trigger listed_properties_purge_changes
  after delete on public.listed_properties
  for each row execute function public.listed_properties_purge_changes();

-- 6) 이미 있는 예정 일정도 한 번 맞춘다(지난 일정은 건드리지 않는다)
update public.schedules set payload = payload
 where deleted_at is null
   and public.visit_schedule_open(payload)
   and jsonb_path_exists(payload, '$.properties[*].listedFromId');
