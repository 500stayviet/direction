-- 049: 인앱 배너 서버 선점(여러 기기 중복 표시 방지) — 팀 공유·채팅
--
-- 정책
-- * 배너 표시 기록은 미확인 배지·읽음 상태와 독립이다. 이 테이블은 "이 계정에서 그 세대/위치의 배너를 표시할 권리"만 기록한다.
-- * 공유: (받는 사용자, 종류, 소유자, 항목 ID)당 한 행, 최신 공유 세대만 저장한다.
--   채팅: (받는 사용자, 방 ID)당 한 행, 최신 메시지 위치((created_at, id))만 저장한다.
-- * 선점 함수는 검증(공유 권한·현재 세대 / 방 참여·수신·미읽음·숨김·수명·실제 메시지)과 "더 최신인 값에만 기록"을
--   같은 트랜잭션에서 수행한다. 동시 요청 중 승자는 ON CONFLICT … WHERE 로 정확히 한 건이다.
-- * 일반 profiles.ui_prefs 와 무관한 별도 테이블이라 일반 설정 저장이 이 기록을 덮어쓸 수 없다.
-- * 수명: 사용자·소유자 삭제(auth.users)와 방 삭제(30일 정리 포함)는 cascade. 공유 행은 원본 항목이 영구 삭제(DELETE)될 때만
--   AFTER DELETE 트리거로 정리한다. 공유 해제·soft delete 는 기록과 세대 단조성을 유지한다.
-- 오류 코드: PB001 잘못된 입력, PB002 거절(공유 권한·세대·참여·미읽음 조건 불일치)
-- 권한: service_role 전용 (RLS 활성, anon/authenticated 거부)

create table if not exists public.in_app_share_banner_claims (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('customers', 'properties', 'navi')),
  owner_id uuid not null references auth.users (id) on delete cascade,
  item_id text not null check (char_length(item_id) between 1 and 200),
  -- 0 은 038·040 이전부터 공유된 행의 유효한 세대다(재공유 시 0→1). 필드 자체가 없는 경우는 클라이언트가 요청하지 않는다.
  generation bigint not null check (generation >= 0),
  claimed_at timestamptz not null default now(),
  primary key (user_id, kind, owner_id, item_id)
);

-- 소유자·항목 기준 정리·조회
create index if not exists in_app_share_banner_claims_item_idx
  on public.in_app_share_banner_claims (owner_id, kind, item_id);

create table if not exists public.in_app_chat_banner_claims (
  user_id uuid not null references auth.users (id) on delete cascade,
  thread_id uuid not null references public.property_inquiry_threads (id) on delete cascade,
  last_at timestamptz not null,
  last_message_id uuid not null,
  claimed_at timestamptz not null default now(),
  primary key (user_id, thread_id)
);

create index if not exists in_app_chat_banner_claims_thread_idx
  on public.in_app_chat_banner_claims (thread_id);

alter table public.in_app_share_banner_claims enable row level security;
alter table public.in_app_chat_banner_claims enable row level security;
revoke all on table public.in_app_share_banner_claims from anon, authenticated;
revoke all on table public.in_app_chat_banner_claims from anon, authenticated;
grant all on table public.in_app_share_banner_claims to service_role;
grant all on table public.in_app_chat_banner_claims to service_role;

-- 원본 행이 영구 삭제(DELETE)될 때만 그 항목의 수신자 표시 기록을 지운다.
-- 공유 해제·soft delete(deleted_at)는 UPDATE 이므로 기록과 세대 단조성이 그대로 유지된다.
create or replace function public.purge_in_app_share_banner_claims()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  delete from public.in_app_share_banner_claims c
  where c.kind = tg_argv[0] and c.owner_id = old.user_id and c.item_id = old.id::text;
  return null;
end;
$$;

drop trigger if exists in_app_share_banner_purge on public.customers;
create trigger in_app_share_banner_purge after delete on public.customers
  for each row execute function public.purge_in_app_share_banner_claims('customers');
drop trigger if exists in_app_share_banner_purge on public.listed_properties;
create trigger in_app_share_banner_purge after delete on public.listed_properties
  for each row execute function public.purge_in_app_share_banner_claims('properties');
drop trigger if exists in_app_share_banner_purge on public.schedules;
create trigger in_app_share_banner_purge after delete on public.schedules
  for each row execute function public.purge_in_app_share_banner_claims('navi');

-- 공유 배너 선점 — 'won'(이 요청이 최신 세대를 처음 기록) / 'lost'(이미 같거나 더 최신 세대가 기록됨).
-- 검증 실패(내 항목·공유 아님·삭제·다른 팀·현재 세대와 다름)는 PB002.
create or replace function public.claim_share_banner(
  p_user uuid,
  p_kind text,
  p_owner uuid,
  p_item text,
  p_generation bigint
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_ws uuid;
  v_shared boolean;
  v_gen bigint;
  v_created_by text;
  v_found boolean := false;
  v_won boolean;
begin
  if p_user is null or p_owner is null or p_user = p_owner
     or p_kind not in ('customers', 'properties', 'navi')
     or coalesce(p_item, '') = '' or char_length(p_item) > 200
     or p_generation is null or p_generation < 0 then
    raise exception 'invalid_banner_claim' using errcode = 'PB001';
  end if;

  -- 실제 행을 공유 잠금한 상태에서 권한과 현재 세대를 확인한다(공유 해제·재공유와 직렬화).
  if p_kind = 'customers' then
    select e.workspace_id, coalesce(e.workspace_shared, false), e.workspace_share_generation, e.created_by::text
      into v_ws, v_shared, v_gen, v_created_by
    from public.customers e
    where e.user_id = p_owner and e.id = p_item and e.deleted_at is null
    for share;
    v_found := found;
  elsif p_kind = 'properties' then
    select e.workspace_id, coalesce(e.workspace_shared, false), e.workspace_share_generation, e.created_by::text
      into v_ws, v_shared, v_gen, v_created_by
    from public.listed_properties e
    where e.user_id = p_owner and e.id = p_item and e.deleted_at is null
    for share;
    v_found := found;
  else
    select e.workspace_id, coalesce(e.workspace_shared, false), e.workspace_share_generation, e.created_by::text
      into v_ws, v_shared, v_gen, v_created_by
    from public.schedules e
    where e.user_id = p_owner and e.id = p_item and e.deleted_at is null
    for share;
    v_found := found;
  end if;

  if not v_found or not v_shared or v_ws is null
     or coalesce(v_created_by, '') = p_user::text
     or v_gen is distinct from p_generation
     or not exists (
       select 1 from public.workspace_members wm
       where wm.user_id = p_user and wm.workspace_id = v_ws
     ) then
    raise exception 'banner_claim_rejected' using errcode = 'PB002';
  end if;

  insert into public.in_app_share_banner_claims as c (user_id, kind, owner_id, item_id, generation)
  values (p_user, p_kind, p_owner, p_item, p_generation)
  on conflict (user_id, kind, owner_id, item_id) do update
    set generation = excluded.generation, claimed_at = now()
    where c.generation < excluded.generation
  returning true into v_won;

  return case when coalesce(v_won, false) then 'won' else 'lost' end;
end;
$$;

-- 채팅 배너 선점 — 위치 (created_at, id) 가 더 최신일 때만 기록한다.
-- 서버가 방 참여·수명·실제 메시지(수신·미읽음·숨김 경계 뒤)를 확인한다. p_at 은 마이크로초 정밀도 ISO 문자열.
create or replace function public.claim_chat_banner(
  p_user uuid,
  p_thread_id uuid,
  p_at text,
  p_message_id uuid
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_thread public.property_inquiry_threads%rowtype;
  v_cutoff timestamptz := public.property_inquiry_retention_cutoff();
  v_at timestamptz;
  v_msg public.property_inquiry_messages%rowtype;
  v_h public.property_inquiry_thread_hides%rowtype;
  v_won boolean;
begin
  if p_user is null or p_thread_id is null or p_message_id is null or p_at is null
     or p_at !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$' then
    raise exception 'invalid_banner_claim' using errcode = 'PB001';
  end if;
  v_at := p_at::timestamptz;

  -- 방을 공유 잠금 — 정리(skip locked)·숨기기(for update)와 교착 없이 같은 시점의 상태를 본다
  select * into v_thread
  from public.property_inquiry_threads
  where id = p_thread_id
  for share;
  if not found or p_user not in (v_thread.customer_owner_id, v_thread.property_owner_id)
     or v_thread.last_message_at < v_cutoff then
    raise exception 'banner_claim_rejected' using errcode = 'PB002';
  end if;

  select * into v_msg
  from public.property_inquiry_messages m
  where m.id = p_message_id and m.thread_id = p_thread_id;
  if not found or v_msg.created_at is distinct from v_at
     or v_msg.created_at < v_cutoff or v_msg.sender_id = p_user
     or exists (
       select 1 from public.property_inquiry_message_reads r
       where r.user_id = p_user and r.message_id = v_msg.id
     ) then
    raise exception 'banner_claim_rejected' using errcode = 'PB002';
  end if;

  select * into v_h
  from public.property_inquiry_thread_hides h
  where h.thread_id = p_thread_id and h.user_id = p_user;
  if found and (v_msg.created_at, v_msg.id) <= (v_h.boundary_at, v_h.boundary_message_id) then
    raise exception 'banner_claim_rejected' using errcode = 'PB002';
  end if;

  insert into public.in_app_chat_banner_claims as c (user_id, thread_id, last_at, last_message_id)
  values (p_user, p_thread_id, v_msg.created_at, v_msg.id)
  on conflict (user_id, thread_id) do update
    set last_at = excluded.last_at, last_message_id = excluded.last_message_id, claimed_at = now()
    where (excluded.last_at, excluded.last_message_id) > (c.last_at, c.last_message_id)
  returning true into v_won;

  return case when coalesce(v_won, false) then 'won' else 'lost' end;
end;
$$;

revoke all on function public.purge_in_app_share_banner_claims() from public, anon, authenticated;
revoke all on function public.claim_share_banner(uuid, text, uuid, text, bigint) from public, anon, authenticated;
revoke all on function public.claim_chat_banner(uuid, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.claim_share_banner(uuid, text, uuid, text, bigint) to service_role;
grant execute on function public.claim_chat_banner(uuid, uuid, text, uuid) to service_role;

-- =============================================================================
-- SQL 검증 기준 (격리 DB 에서 Codex 가 확인)
--  1. 같은 (사용자,종류,소유자,항목,세대) 동시 claim_share_banner N건 → 'won' 정확히 1건, 나머지 'lost'.
--     더 높은 세대는 다시 'won', 낮은/같은 세대는 'lost'(기록이 내려가지 않음).
--  2. 현재 세대와 다른 값·공유 해제·삭제·다른 팀·본인 항목은 PB002. 다른 사용자의 기록은 서로 독립.
--  3. claim_chat_banner 동시 N건 → 'won' 1건. 더 큰 (created_at, id) 만 'won'. 읽음·본인 발신·숨김 경계 이하·만료·비참여자·
--     다른 방 메시지·시각 불일치는 PB002. 마이크로초만 다른 두 메시지는 서로 다른 위치다.
--  4. authenticated/anon 은 새 테이블·함수 접근 거부. 사용자·방 삭제 시 기록 cascade.
-- =============================================================================
