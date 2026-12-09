-- =============================================================================
-- 030: 외부 협력업체 매칭 문의 (1:1 텍스트 대화)   ※ 미적용 — Codex 검수 후 적용
--
-- 구조
-- * property_inquiry_threads        : 참여자(고객 소유자·매물 소유자) 대화방. 참여자 SELECT RLS.
--                                     최초 문의 방향(initiator_*)·최초 공개 요약(target_summary)을 보존하고
--                                     마지막 메시지(id·보낸 사람·본문·시각)를 같은 트랜잭션에서 갱신한다.
-- * property_inquiry_thread_links   : 원본 고객/매물 ID 연결(서버 전용). 방향 독립 unique 키로 한 방만 유지.
--                                     일반 역할(anon/authenticated)에는 권한을 주지 않는다.
-- * property_inquiry_messages       : 텍스트 메시지(1~1000자) + 요청 식별자(중복 전송 방지)
-- * create_property_inquiry(...)    : 새 방 생성(선택적 최초 메시지 포함) — 행 잠금과 현재 상태 확인, 원자적
-- * send_property_inquiry_message() : 메시지 추가 + 방 갱신 + 속도 제한, 원자적
--
-- 권한: 두 RPC 는 SECURITY DEFINER + 고정 search_path, service_role 만 실행.
--       세 테이블 모두 anon/authenticated 에 직접 권한을 주지 않는다(상대 계정 ID·보낸 사람 ID·원본 ID 보호).
--       클라이언트는 서버 API(공개 응답)만 사용한다. RLS 와 참여자 정책은 방어선으로 유지한다.
--
-- 오류 코드(SQLSTATE): PI001 문의 불가(공유 철회·완료·삭제·소유 불일치), PI002 속도 제한(HINT=재시도 초),
--                     PI003 잘못된 입력, PI004 대화 없음/참여자 아님
--
-- 028·029 이후에 적용합니다. 001~029 원본은 수정하지 않습니다.
-- =============================================================================

create table if not exists public.property_inquiry_threads (
  id uuid primary key default gen_random_uuid(),
  customer_owner_id uuid not null references auth.users (id) on delete cascade,
  property_owner_id uuid not null references auth.users (id) on delete cascade,
  -- 최초 문의 방향: customer = 고객 소유자가 외부 매물에 문의, property = 매물 소유자가 외부 고객에 문의
  initiator_kind text not null check (initiator_kind in ('customer', 'property')),
  initiator_id uuid not null,
  -- 최초 문의 시점의 공개 DTO 스냅샷(원본 주소·메모·전화번호 없음)
  target_summary jsonb not null default '{}'::jsonb,
  last_message_id uuid,
  last_message_sender_id uuid,
  last_message_body text,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint property_inquiry_threads_distinct_parties
    check (customer_owner_id <> property_owner_id),
  constraint property_inquiry_threads_initiator_matches
    check (
      initiator_id = case initiator_kind
        when 'customer' then customer_owner_id
        else property_owner_id
      end
    )
);

create index if not exists property_inquiry_threads_customer_owner_idx
  on public.property_inquiry_threads (customer_owner_id, last_message_at desc, id desc);
create index if not exists property_inquiry_threads_property_owner_idx
  on public.property_inquiry_threads (property_owner_id, last_message_at desc, id desc);

create table if not exists public.property_inquiry_thread_links (
  thread_id uuid primary key references public.property_inquiry_threads (id) on delete cascade,
  customer_owner_id uuid not null,
  property_owner_id uuid not null,
  customer_id text not null,
  property_id text not null,
  -- 문의 방향과 무관한 고유 키 — 양방향 재요청·동시 생성에서도 한 방
  constraint property_inquiry_thread_links_unique_pair
    unique (customer_owner_id, property_owner_id, customer_id, property_id)
);

create table if not exists public.property_inquiry_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.property_inquiry_threads (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  client_request_id text not null check (client_request_id ~ '^[A-Za-z0-9_-]{8,64}$'),
  created_at timestamptz not null default now(),
  constraint property_inquiry_messages_request_once
    unique (thread_id, sender_id, client_request_id)
);

create index if not exists property_inquiry_messages_thread_idx
  on public.property_inquiry_messages (thread_id, created_at desc, id desc);
create index if not exists property_inquiry_messages_sender_idx
  on public.property_inquiry_messages (sender_id, created_at desc);

-- ---------------------------------------------------------------------------
-- RLS / 권한
-- ---------------------------------------------------------------------------
alter table public.property_inquiry_threads enable row level security;
alter table public.property_inquiry_thread_links enable row level security;
alter table public.property_inquiry_messages enable row level security;

drop policy if exists "property_inquiry_threads_select_participant"
  on public.property_inquiry_threads;
create policy "property_inquiry_threads_select_participant"
  on public.property_inquiry_threads for select
  using (auth.uid() = customer_owner_id or auth.uid() = property_owner_id);

drop policy if exists "property_inquiry_messages_select_participant"
  on public.property_inquiry_messages;
create policy "property_inquiry_messages_select_participant"
  on public.property_inquiry_messages for select
  using (
    exists (
      select 1
      from public.property_inquiry_threads t
      where t.id = property_inquiry_messages.thread_id
        and (auth.uid() = t.customer_owner_id or auth.uid() = t.property_owner_id)
    )
  );

-- 링크 테이블에는 정책을 두지 않는다(RLS 켜짐 + 권한 회수 = 서버 전용)
-- threads/messages 의 참여자 정책은 권한이 열릴 경우를 대비한 방어선이다
revoke all on table public.property_inquiry_threads from anon, authenticated;
revoke all on table public.property_inquiry_thread_links from anon, authenticated;
revoke all on table public.property_inquiry_messages from anon, authenticated;
-- authenticated 에는 어떤 권한도 주지 않는다 — 직접 SELECT 하면 상대 계정 ID 가 드러나므로 API 로만 조회한다
-- (이후 Realtime 등으로 직접 읽기가 필요해지면 안전한 컬럼만 별도 뷰/컬럼 권한으로 연다)
grant all on table public.property_inquiry_threads to service_role;
grant all on table public.property_inquiry_thread_links to service_role;
grant all on table public.property_inquiry_messages to service_role;

-- ---------------------------------------------------------------------------
-- 메시지 전송 — 추가 + 방 갱신 + 속도 제한 (한 트랜잭션)
--   * 같은 (방, 보낸 사람, 요청 식별자) 재전송은 기존 메시지를 돌려주고 한도에 포함하지 않는다
--   * 계정별 분당 20건, 같은 방의 보낸 사람별 분당 10건(두 참여자 합산 아님)
--   * 계정 단위 advisory lock 으로 동시 전송에도 한도를 유지한다(항상 계정 lock → 방 행 lock 순서)
--   * 시각은 방의 마지막 시각보다 항상 뒤(단조 증가)
-- ---------------------------------------------------------------------------
create or replace function public.send_property_inquiry_message(
  p_actor uuid,
  p_thread_id uuid,
  p_body text,
  p_client_request_id text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_thread public.property_inquiry_threads%rowtype;
  v_existing public.property_inquiry_messages%rowtype;
  v_body text := btrim(coalesce(p_body, ''));
  v_at timestamptz;
  v_id uuid;
  v_count integer;
  v_oldest timestamptz;
begin
  if p_actor is null or p_thread_id is null
     or char_length(v_body) not between 1 and 1000
     or p_client_request_id is null
     or p_client_request_id !~ '^[A-Za-z0-9_-]{8,64}$' then
    raise exception 'invalid_message' using errcode = 'PI003';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('property_inquiry_rate:' || p_actor::text, 0));

  select * into v_thread
  from public.property_inquiry_threads
  where id = p_thread_id
  for update;
  if not found or p_actor not in (v_thread.customer_owner_id, v_thread.property_owner_id) then
    raise exception 'thread_not_found' using errcode = 'PI004';
  end if;

  select * into v_existing
  from public.property_inquiry_messages
  where thread_id = p_thread_id
    and sender_id = p_actor
    and client_request_id = p_client_request_id;
  if found then
    return jsonb_build_object(
      'duplicate', true,
      'message', jsonb_build_object(
        'id', v_existing.id,
        'sender_id', v_existing.sender_id,
        'body', v_existing.body,
        'created_at', v_existing.created_at
      )
    );
  end if;

  select count(*), min(created_at) into v_count, v_oldest
  from public.property_inquiry_messages
  where sender_id = p_actor
    and created_at > clock_timestamp() - interval '1 minute';
  if v_count >= 20 then
    raise exception 'rate_limited'
      using errcode = 'PI002',
            hint = greatest(1, ceil(extract(epoch from
              (v_oldest + interval '1 minute' - clock_timestamp()))))::text;
  end if;

  select count(*), min(created_at) into v_count, v_oldest
  from public.property_inquiry_messages
  where thread_id = p_thread_id
    and sender_id = p_actor
    and created_at > clock_timestamp() - interval '1 minute';
  if v_count >= 10 then
    raise exception 'rate_limited'
      using errcode = 'PI002',
            hint = greatest(1, ceil(extract(epoch from
              (v_oldest + interval '1 minute' - clock_timestamp()))))::text;
  end if;

  v_at := greatest(clock_timestamp(), v_thread.last_message_at + interval '1 microsecond');

  insert into public.property_inquiry_messages
    (thread_id, sender_id, body, client_request_id, created_at)
  values (p_thread_id, p_actor, v_body, p_client_request_id, v_at)
  returning id into v_id;

  update public.property_inquiry_threads
  set last_message_id = v_id,
      last_message_sender_id = p_actor,
      last_message_body = v_body,
      last_message_at = v_at
  where id = p_thread_id;

  return jsonb_build_object(
    'duplicate', false,
    'message', jsonb_build_object(
      'id', v_id,
      'sender_id', p_actor,
      'body', v_body,
      'created_at', v_at
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 새 방 생성 — 고객·매물 행을 잠그고 현재 상태를 DB 에서도 확인한다(선택적 최초 메시지 포함, 원자적)
--   * 기준 쪽: 요청자 소유·미삭제·미완료·비데모
--   * 대상 쪽: 위 조건 + 협업 공유(network_shared) ON, 같은 팀의 팀 공유 ON 건은 내부 매칭 우선이라 제외
--   * 매칭 조건 자체는 앱(서버)이 판정하고, 이 함수는 그 사이 공유 철회·완료·삭제·소유 변경이 없었는지 확인한다
--   * 통과하면 방향 독립 키로 기존 방을 찾거나 새로 만든다(최초 방향·공개 요약은 새로 만들 때만 저장)
-- ---------------------------------------------------------------------------
create or replace function public.create_property_inquiry(
  p_actor uuid,
  p_base_kind text,
  p_base_id text,
  p_target_id text,
  p_target_owner_id uuid,
  p_base_state jsonb,
  p_target_state jsonb,
  p_summary jsonb,
  p_first_message text default null,
  p_client_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_cust_owner uuid;
  v_prop_owner uuid;
  v_cust_id text;
  v_prop_id text;
  v_c record;
  v_p record;
  v_ws uuid;
  v_target_ws uuid;
  v_target_ws_shared boolean;
  v_cur_c jsonb;
  v_cur_p jsonb;
  v_thread_id uuid;
  v_created boolean := false;
  v_msg jsonb := null;
begin
  if p_actor is null or p_target_owner_id is null or p_actor = p_target_owner_id
     or p_base_kind not in ('customer', 'property')
     or coalesce(p_base_id, '') = '' or char_length(p_base_id) > 200
     or coalesce(p_target_id, '') = '' or char_length(p_target_id) > 200
     or p_summary is null or jsonb_typeof(p_summary) <> 'object'
     or p_base_state is null or jsonb_typeof(p_base_state) <> 'object'
     or p_target_state is null or jsonb_typeof(p_target_state) <> 'object'
     or (p_first_message is not null and p_client_request_id is null) then
    raise exception 'invalid_inquiry' using errcode = 'PI003';
  end if;

  if p_base_kind = 'customer' then
    v_cust_owner := p_actor;  v_cust_id := p_base_id;
    v_prop_owner := p_target_owner_id;  v_prop_id := p_target_id;
  else
    v_prop_owner := p_actor;  v_prop_id := p_base_id;
    v_cust_owner := p_target_owner_id;  v_cust_id := p_target_id;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(
    'property_inquiry_pair:' || v_cust_owner::text || ':' || v_cust_id || ':'
      || v_prop_owner::text || ':' || v_prop_id, 0));

  select user_id, id, deleted_at, network_shared, workspace_id, workspace_shared, payload
    into v_c
  from public.customers
  where user_id = v_cust_owner and id = v_cust_id
  for share;
  if not found then
    raise exception 'inquiry_unavailable' using errcode = 'PI001';
  end if;

  select user_id, id, deleted_at, network_shared, workspace_id, workspace_shared, payload
    into v_p
  from public.listed_properties
  where user_id = v_prop_owner and id = v_prop_id
  for share;
  if not found then
    raise exception 'inquiry_unavailable' using errcode = 'PI001';
  end if;

  if v_c.deleted_at is not null or v_p.deleted_at is not null
     or (v_c.payload ->> 'contractCompleted') = 'true'
     or (v_p.payload ->> 'contractCompleted') = 'true'
     or v_c.id like 'demo\_%' or v_p.id like 'demo\_%' then
    raise exception 'inquiry_unavailable' using errcode = 'PI001';
  end if;

  -- 서버가 매칭 판정에 쓴 행 상태와 지금 잠근 행이 같은지 — 금액·유형·조건·기간 등 payload 전체 포함
  -- (jsonb 동등 비교: 키 순서·숫자 표기에 영향받지 않음). 다르면 서버가 다시 판정하도록 PI001
  v_cur_c := jsonb_build_object(
    'payload', v_c.payload,
    'network_shared', coalesce(v_c.network_shared, false),
    'workspace_shared', coalesce(v_c.workspace_shared, false),
    'workspace_id', v_c.workspace_id,
    'deleted_at', v_c.deleted_at);
  v_cur_p := jsonb_build_object(
    'payload', v_p.payload,
    'network_shared', coalesce(v_p.network_shared, false),
    'workspace_shared', coalesce(v_p.workspace_shared, false),
    'workspace_id', v_p.workspace_id,
    'deleted_at', v_p.deleted_at);
  if p_base_kind = 'customer' then
    if v_cur_c is distinct from p_base_state or v_cur_p is distinct from p_target_state then
      raise exception 'inquiry_state_changed' using errcode = 'PI001';
    end if;
  else
    if v_cur_p is distinct from p_base_state or v_cur_c is distinct from p_target_state then
      raise exception 'inquiry_state_changed' using errcode = 'PI001';
    end if;
  end if;

  if p_base_kind = 'customer' then
    if v_p.network_shared is not true then
      raise exception 'inquiry_unavailable' using errcode = 'PI001';
    end if;
    v_target_ws := v_p.workspace_id;
    v_target_ws_shared := v_p.workspace_shared;
  else
    if v_c.network_shared is not true then
      raise exception 'inquiry_unavailable' using errcode = 'PI001';
    end if;
    v_target_ws := v_c.workspace_id;
    v_target_ws_shared := v_c.workspace_shared;
  end if;

  select workspace_id into v_ws
  from public.workspace_members
  where user_id = p_actor
  limit 1;
  if v_ws is not null and v_target_ws is not distinct from v_ws and v_target_ws_shared is true then
    raise exception 'inquiry_unavailable' using errcode = 'PI001';
  end if;

  select thread_id into v_thread_id
  from public.property_inquiry_thread_links
  where customer_owner_id = v_cust_owner
    and property_owner_id = v_prop_owner
    and customer_id = v_cust_id
    and property_id = v_prop_id;

  if v_thread_id is null then
    insert into public.property_inquiry_threads
      (customer_owner_id, property_owner_id, initiator_kind, initiator_id, target_summary)
    values (v_cust_owner, v_prop_owner, p_base_kind, p_actor, p_summary)
    returning id into v_thread_id;

    insert into public.property_inquiry_thread_links
      (thread_id, customer_owner_id, property_owner_id, customer_id, property_id)
    values (v_thread_id, v_cust_owner, v_prop_owner, v_cust_id, v_prop_id);
    v_created := true;
  end if;

  if p_first_message is not null then
    -- 실패(속도 제한 등)하면 방 생성까지 함께 롤백된다
    v_msg := public.send_property_inquiry_message(
      p_actor, v_thread_id, p_first_message, p_client_request_id);
    if v_msg is null or v_msg -> 'message' is null then
      raise exception 'first_message_missing' using errcode = 'PI003';
    end if;
  end if;

  return jsonb_build_object('thread_id', v_thread_id, 'created', v_created, 'message', v_msg);
end;
$$;

revoke all on function public.send_property_inquiry_message(uuid, uuid, text, text)
  from public, anon, authenticated;
revoke all on function public.create_property_inquiry(uuid, text, text, text, uuid, jsonb, jsonb, jsonb, text, text)
  from public, anon, authenticated;
grant execute on function public.send_property_inquiry_message(uuid, uuid, text, text)
  to service_role;
grant execute on function public.create_property_inquiry(uuid, text, text, text, uuid, jsonb, jsonb, jsonb, text, text)
  to service_role;

-- =============================================================================
-- SQL 검증 기준 (적용 전 격리 DB 에서 Codex 가 확인)
--  1. authenticated 로 세 테이블(threads/links/messages)의 SELECT·INSERT·UPDATE·DELETE 가 모두 거부된다.
--  2. (RLS 정책 방어선) 권한을 임시로 부여해 검사할 경우에도 참여자가 아닌 계정은 threads/messages 0행이다.
--  3. authenticated/anon 으로 두 RPC 실행이 거부되고 service_role 만 성공한다.
--  4. 같은 고객·매물 쌍을 고객 방향·매물 방향으로 번갈아, 또는 동시에 요청해도 방이 1개이고
--     initiator_kind·target_summary 는 최초 값이 유지된다.
--  5. 대상의 network_shared 해제, contractCompleted, deleted_at 설정 뒤 create 가 PI001 로 실패한다.
--     같은 팀의 workspace_shared=true 대상도 PI001 이다.
--  6. send: 같은 client_request_id 재전송은 duplicate=true 로 같은 메시지를 돌려주고 행이 늘지 않는다.
--  7. send: 계정별 분당 21번째는 PI002(HINT 초), 같은 방 보낸 사람별 11번째도 PI002 이며 상대 참여자의 한도에 영향이 없다.
--     중복 재전송은 한도에 포함되지 않는다. 동시 25건 전송에도 20건을 넘지 않는다.
--  8. 메시지 추가 뒤 threads.last_message_id/sender/body/at 이 같은 값이고 last_message_at 이 단조 증가한다.
--  9. 최초 메시지가 한도 등으로 실패하면 방과 링크도 생성되지 않는다.
-- 10. 두 RPC 의 prosecdef=true 이고 proconfig 에 search_path 가 고정돼 있다.
-- 11. create: p_base_state/p_target_state 가 잠근 현재 행과 다르면(payload 의 금액·유형·조건·기간 변경,
--     network_shared/workspace_shared/workspace_id/deleted_at 변경) PI001, 같으면 통과한다.
--     jsonb 키 순서만 다르거나 숫자 표기(1 vs 1.0)만 다른 경우는 같은 상태로 본다.
-- 12. create: 최초 메시지가 있는데 결과에 메시지가 없는 경우는 없다(PI003 로 롤백).
-- =============================================================================
