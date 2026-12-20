-- 050: 알림 확인(acknowledgement) 공통 기반 — 2-D0 (격리 환경 전용 준비)
--
-- 정책
-- * 이 테이블은 "이 계정이 이 알림 사건을 확인했다"는 사실만 기록한다. 본문·전화번호·이름·연락처는 저장하지 않는다.
-- * (수신자, 종류, 정규화 사건 키)당 한 행. 같은 확인을 다시 보내도 같은 행·같은 순번을 돌려준다(멱등).
-- * 확인 시각은 서버 시각이다(클라이언트 시각을 받지 않는다).
-- * 증분 조회용 순번(seq)은 수신자별 카운터 행을 FOR UPDATE 로 잠근 채 부여한다. 같은 수신자의 쓰기는 직렬화되므로
--   순번 = 커밋 순서이며 공백이 없다(일반 sequence 처럼 낮은 순번이 늦게 커밋되어 증분 조회에서 영구 누락되지 않는다).
-- * ack_alert 는 service_role 전용(EXECUTE 권한)이므로 security invoker 로 둔다(권한 상승 없음).
-- * D0 에서 확인을 기록할 수 있는 종류는 합성 사건(synthetic)뿐이다. 실서비스 종류(match 등)는 이 함수가 항상 거절한다.
--   합성 사건은 alert_synthetic_events 에 service_role 이 만든 "본인 소유·현재 세대·유효기간 내" 행일 때만 인정한다.
-- * 읽기: 본인 행만 SELECT(RLS) + Realtime publication. 쓰기: service_role 전용(검증된 서버 경로만).
-- 오류 코드: PA001 잘못된 입력, PA002 거절(권한·세대·종류 불일치)
-- 롤백: supabase/rollback/050_alert_acknowledgements.sql (migrations 밖 — 자동 적용 대상 아님)

create table if not exists public.alert_ack_cursors (
  user_id uuid primary key references auth.users (id) on delete cascade,
  last_seq bigint not null default 0 check (last_seq >= 0)
);

create table if not exists public.alert_acknowledgements (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('synthetic', 'match', 'newMatch', 'external', 'share', 'chat')),
  event_key text not null check (char_length(event_key) between 1 and 300),
  seq bigint not null check (seq >= 1),
  acked_at timestamptz not null default clock_timestamp(),
  primary key (user_id, kind, event_key),
  unique (user_id, seq)
);

-- 합성 사건(테스트 전용). 불투명 UUID + 세대. 세대를 올리면 이전 세대 확인은 새 사건에 번지지 않는다.
create table if not exists public.alert_synthetic_events (
  event_id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  generation bigint not null default 0 check (generation >= 0),
  valid_until timestamptz not null default (now() + interval '1 hour'),
  created_at timestamptz not null default now()
);

create index if not exists alert_synthetic_events_user_idx on public.alert_synthetic_events (user_id);

alter table public.alert_ack_cursors enable row level security;
alter table public.alert_acknowledgements enable row level security;
alter table public.alert_synthetic_events enable row level security;

revoke all on table public.alert_ack_cursors from anon, authenticated;
revoke all on table public.alert_synthetic_events from anon, authenticated;
revoke all on table public.alert_acknowledgements from anon, authenticated;
grant all on table public.alert_ack_cursors to service_role;
grant all on table public.alert_synthetic_events to service_role;
grant all on table public.alert_acknowledgements to service_role;
-- 본인 조회만(쓰기 권한 없음)
grant select on table public.alert_acknowledgements to authenticated;

drop policy if exists alert_acknowledgements_select_own on public.alert_acknowledgements;
create policy alert_acknowledgements_select_own on public.alert_acknowledgements
  for select to authenticated
  using (user_id = (select auth.uid()));

-- 증분 조회: (user_id, seq) unique 인덱스가 그대로 쓰인다.

-- 확인 기록 — 같은 수신자의 쓰기를 직렬화하고(순번 = 커밋 순서), 같은 사건은 기존 행을 그대로 돌려준다.
-- 반환: seq, created(이번 호출에서 새로 기록했는지), acked_at
create or replace function public.ack_alert(
  p_user uuid,
  p_kind text,
  p_event uuid,
  p_generation bigint
)
returns table (seq bigint, created boolean, acked_at timestamptz)
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_key text;
  v_seq bigint;
  v_row public.alert_acknowledgements%rowtype;
begin
  if p_user is null or p_kind is null or p_event is null or p_generation is null or p_generation < 0 then
    raise exception 'invalid input' using errcode = 'PA001';
  end if;
  -- D0: 실서비스 종류는 어떤 경우에도 수락하지 않는다(권한 검증 경로가 아직 없다).
  if p_kind <> 'synthetic' then
    raise exception 'kind not enabled' using errcode = 'PA002';
  end if;

  -- 수신자별 직렬화(없으면 만든다). 이 잠금은 트랜잭션 끝까지 유지된다.
  insert into public.alert_ack_cursors (user_id) values (p_user) on conflict (user_id) do nothing;
  perform 1 from public.alert_ack_cursors c where c.user_id = p_user for update;

  -- 권한: 본인 소유·현재 세대·유효기간 내 합성 사건만(수신자 잠금 안에서 확인).
  -- FOR SHARE: 이 트랜잭션이 끝날 때까지 세대 교체(UPDATE)가 기다리므로 검증과 기록 사이에 세대가 바뀌지 않는다.
  -- 만료는 트랜잭션 시작 시각(now)이 아니라 실제 시각(clock_timestamp)으로 판정한다.
  perform 1 from public.alert_synthetic_events e
   where e.event_id = p_event and e.user_id = p_user and e.generation = p_generation and e.valid_until > clock_timestamp()
   for share;
  if not found then
    raise exception 'not allowed' using errcode = 'PA002';
  end if;

  v_key := 'syn:' || lower(p_event::text) || ':' || p_generation::text;

  select * into v_row from public.alert_acknowledgements a
   where a.user_id = p_user and a.kind = p_kind and a.event_key = v_key;
  if found then
    return query select v_row.seq, false, v_row.acked_at;
    return;
  end if;

  update public.alert_ack_cursors c set last_seq = c.last_seq + 1 where c.user_id = p_user returning c.last_seq into v_seq;
  insert into public.alert_acknowledgements (user_id, kind, event_key, seq)
    values (p_user, p_kind, v_key, v_seq)
    returning * into v_row;
  return query select v_row.seq, true, v_row.acked_at;
end;
$$;

revoke all on function public.ack_alert(uuid, text, uuid, bigint) from public, anon, authenticated;
grant execute on function public.ack_alert(uuid, text, uuid, bigint) to service_role;

-- 2-D1: 내부 매칭 확인(match / newMatch) — 쌍 단위(고객·매물 UUID).
-- * 사건 키는 'pair:고객UUID::매물UUID'(소문자). 종류(match/newMatch)별로 한 행, 방향·발생 시각과 무관.
-- * 이 함수는 키 형식·종류만 검사하고 수신자별 순번을 직렬화해 부여한다(멱등). "지금 허용되는 매칭인가"
--   (소속·팀 공유·숨김·삭제)는 호출하는 서버 라우트가 service_role 로 먼저 검증한다 — 함수는 service_role 전용이다.
-- * 실서비스 종류 중 이 단계에서 받는 것은 match / newMatch 뿐이다(external·share·chat 은 항상 거절).
create or replace function public.ack_alert_pair(
  p_user uuid,
  p_kind text,
  p_customer uuid,
  p_property uuid
)
returns table (seq bigint, created boolean, acked_at timestamptz)
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_key text;
  v_seq bigint;
  v_row public.alert_acknowledgements%rowtype;
begin
  if p_user is null or p_kind is null or p_customer is null or p_property is null then
    raise exception 'invalid input' using errcode = 'PA001';
  end if;
  if p_kind not in ('match', 'newMatch') then
    raise exception 'kind not enabled' using errcode = 'PA002';
  end if;

  v_key := 'pair:' || lower(p_customer::text) || '::' || lower(p_property::text);

  -- 수신자별 직렬화(없으면 만든다). 이 잠금은 트랜잭션 끝까지 유지된다.
  insert into public.alert_ack_cursors (user_id) values (p_user) on conflict (user_id) do nothing;
  perform 1 from public.alert_ack_cursors c where c.user_id = p_user for update;

  select * into v_row from public.alert_acknowledgements a
   where a.user_id = p_user and a.kind = p_kind and a.event_key = v_key;
  if found then
    return query select v_row.seq, false, v_row.acked_at;
    return;
  end if;

  update public.alert_ack_cursors c set last_seq = c.last_seq + 1 where c.user_id = p_user returning c.last_seq into v_seq;
  insert into public.alert_acknowledgements (user_id, kind, event_key, seq)
    values (p_user, p_kind, v_key, v_seq)
    returning * into v_row;
  return query select v_row.seq, true, v_row.acked_at;
end;
$$;

revoke all on function public.ack_alert_pair(uuid, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.ack_alert_pair(uuid, text, uuid, uuid) to service_role;

-- 2-D2: 서버가 수신자 본인의 현재 협업 알림 쌍을 검증한 뒤에만 호출한다.
-- 기준 ID는 text, 상대 공개 ID는 대소문자를 구별한다. 다른 종류와 같은 순번 잠금을 사용한다.
create or replace function public.ack_alert_external(p_user uuid, p_key text)
returns table (seq bigint, created boolean)
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_seq bigint;
begin
  if p_user is null or p_key is null or p_key !~
    '^ext:(customer:[A-Za-z0-9_-]{1,128}:nm_p_|property:[A-Za-z0-9_-]{1,128}:nm_c_)[A-Za-z0-9_-]{32}$' then
    raise exception 'invalid input' using errcode = 'PA001';
  end if;
  insert into public.alert_ack_cursors (user_id) values (p_user) on conflict (user_id) do nothing;
  perform 1 from public.alert_ack_cursors c where c.user_id = p_user for update;
  select a.seq into v_seq from public.alert_acknowledgements a
   where a.user_id = p_user and a.kind = 'external' and a.event_key = p_key;
  if found then
    return query select v_seq, false;
    return;
  end if;
  update public.alert_ack_cursors c set last_seq = c.last_seq + 1 where c.user_id = p_user returning c.last_seq into v_seq;
  insert into public.alert_acknowledgements (user_id, kind, event_key, seq)
    values (p_user, 'external', p_key, v_seq);
  return query select v_seq, true;
end;
$$;

revoke all on function public.ack_alert_external(uuid, text) from public, anon, authenticated;
grant execute on function public.ack_alert_external(uuid, text) to service_role;

-- 2-D3: 선점 없이 수신자에게 보이는 현재 세대만 반환한다. 집계 한 행으로 REST 행 제한에 의한 부분 목록을 피한다.
-- 쓰기 경로도 같은 판정을 사용한다. payload, 개인 정보, 타인의 확인은 반환하지 않는다.
create or replace function public.alert_share_snapshot(p_user uuid, p_owner uuid default null, p_item text default null)
returns jsonb
language sql stable security invoker
set search_path = pg_catalog, public
as $$
  with viewer as (
    select m.workspace_id, p.ui_prefs::jsonb as prefs
      from public.workspace_members m join public.profiles p on p.id = m.user_id
     where m.user_id = p_user
  ), entities as (
    select 'customers' as tab, user_id, id, workspace_id, workspace_share_generation as gen
      from public.customers where workspace_shared and deleted_at is null and created_by::text is distinct from p_user::text
    union all
    select 'properties', user_id, id, workspace_id, workspace_share_generation
      from public.listed_properties where workspace_shared and deleted_at is null and created_by::text is distinct from p_user::text
    union all
    select 'navi', user_id, id, workspace_id, workspace_share_generation
      from public.schedules where workspace_shared and deleted_at is null and created_by::text is distinct from p_user::text
  ), visible as (
    select 'share:' || e.tab || ':' || e.user_id::text || ':g' || e.gen::text || ':' || e.id as event_key,
           (coalesce((v.prefs #> array['alerts','unseenShare',e.tab]) ? e.id, false)
             or (coalesce(v.prefs #>> array['alerts','shareSeeded',e.tab], 'false') = 'true'
               and not coalesce((v.prefs #> array['alerts','knownShare',e.tab]) ? e.id, false))) as unread
      from viewer v join entities e on e.workspace_id = v.workspace_id
      join public.workspace_members owner_member
        on owner_member.user_id = e.user_id and owner_member.workspace_id = v.workspace_id
      cross join lateral (select v.prefs #> array['hides',case when e.tab = 'customers' then 'customerGens' else 'propertyGens' end,e.id] as value) g
     where e.user_id <> p_user and (p_owner is null or e.user_id = p_owner) and (p_item is null or e.id = p_item)
       and e.gen between 0 and 9007199254740991 and char_length(e.id) between 1 and 200
       and e.id !~ '[[:cntrl:]]' and e.id not in ('demo_cust_1','demo_prop_1','demo_sch_1','demo_sch_prop_1a')
       and not (
         coalesce((v.prefs #> array['hides',case when e.tab = 'navi' then 'schedules' else e.tab end]) ? e.id, false)
         and (e.tab = 'navi' or e.gen <= coalesce(
           (case when jsonb_typeof(g.value) = 'number' then (g.value #>> '{}')::numeric end), 0))
       )
  )
  select jsonb_build_object('count', count(*), 'events', coalesce(jsonb_agg(jsonb_build_object(
    'key', s.event_key, 'unread', s.unread, 'acked', a.seq is not null
  ) order by s.event_key), '[]'::jsonb))
    from visible s left join public.alert_acknowledgements a
      on a.user_id = p_user and a.kind = 'share' and a.event_key = s.event_key;
$$;

revoke all on function public.alert_share_snapshot(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.alert_share_snapshot(uuid, uuid, text) to service_role;

create or replace function public.ack_alert_share(p_user uuid, p_tab text, p_owner uuid, p_item text, p_generation bigint)
returns table (seq bigint, created boolean)
language plpgsql security invoker
set search_path = pg_catalog, public
as $$
declare
  v_seq bigint;
  v_key text;
  v_table text;
begin
  v_table := case p_tab when 'customers' then 'customers' when 'properties' then 'listed_properties' when 'navi' then 'schedules' end;
  if v_table is null or p_user is null or p_owner is null or coalesce(p_item, '') = ''
     or char_length(p_item) > 200 or p_generation is null or p_generation < 0 then
    raise exception 'invalid input' using errcode = 'PA001';
  end if;
  v_key := 'share:' || p_tab || ':' || p_owner::text || ':g' || p_generation::text || ':' || p_item;
  -- 공유 해제·세대 교체 및 탈퇴와 직렬화한 뒤 같은 권한 판정으로 재검사한다.
  execute format('select 1 from public.%I where user_id = $1 and id = $2 for share', v_table)
    using p_owner, p_item;
  perform 1 from public.workspace_members where user_id in (p_user, p_owner) order by user_id for share;
  if not ((public.alert_share_snapshot(p_user, p_owner, p_item) -> 'events') @>
          jsonb_build_array(jsonb_build_object('key', v_key))) then
    raise exception 'share no longer available' using errcode = 'PA002';
  end if;
  insert into public.alert_ack_cursors (user_id) values (p_user) on conflict (user_id) do nothing;
  perform 1 from public.alert_ack_cursors c where c.user_id = p_user for update;
  select a.seq into v_seq from public.alert_acknowledgements a
   where a.user_id = p_user and a.kind = 'share' and a.event_key = v_key;
  if found then
    return query select v_seq, false;
    return;
  end if;
  update public.alert_ack_cursors c set last_seq = c.last_seq + 1 where c.user_id = p_user returning c.last_seq into v_seq;
  insert into public.alert_acknowledgements (user_id, kind, event_key, seq)
    values (p_user, 'share', v_key, v_seq);
  return query select v_seq, true;
end;
$$;

revoke all on function public.ack_alert_share(uuid, text, uuid, text, bigint) from public, anon, authenticated;
grant execute on function public.ack_alert_share(uuid, text, uuid, text, bigint) to service_role;

-- Realtime: 본인 행 변경 신호(필터 user_id) — RLS 로 타인 행은 전달되지 않는다.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'alert_acknowledgements'
     ) then
    alter publication supabase_realtime add table public.alert_acknowledgements;
  end if;
end;
$$;
