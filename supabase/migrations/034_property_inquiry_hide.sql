-- =============================================================================
-- 034: 문의 채팅 "내 목록에서 숨기기"   ※ 미적용 — Codex 검수 후 적용 (030~033 원본 불변, 이 파일만 신규)
--
-- 정책
-- * 숨기기는 참여자 본인 목록에서만 감춘다. 방·메시지·상대방 목록·읽음 기록은 삭제하지 않는다(30일 보관·033 정리는 그대로).
-- * 경계 = 숨긴 시점의 마지막 메시지 (created_at, id). 방 안의 메시지 순서는 (created_at, id) 로 단조 증가한다
--   (send 가 방 행 잠금 아래 last_message_at + 1µs 이상으로 기록). 경계 이하 메시지는 이 계정의 미읽음에서 빠지지만
--   읽음으로 기록하지는 않는다. 경계 뒤 메시지만 미읽음으로 계산한다.
-- * 숨김 중에도 다시 표시되는 경우: (a) 경계 뒤에 상대가 보낸 메시지가 있을 때(계산으로 판정 — 별도 갱신 없음),
--   (b) 본인이 같은 쌍으로 정상 신규 문의(create_property_inquiry)를 성공했을 때(hidden=false, 경계 유지).
--   본인이 보낸 메시지만으로는 다시 표시하지 않는다. 상대의 숨김 상태와는 독립.
-- * 동시성: 숨기기와 새 메시지가 겹쳐도 새 메시지를 잃지 않는다.
--   - 숨기기는 방 행을 for update 로 잠가 send(같은 잠금)와 직렬화한다. 요청은 목록 스냅샷에서 실제로 본 마지막 메시지 ID
--     (빈 방이면 null = 본 메시지 없음)를 반드시 명시한다. 경계는 그 메시지이므로 그 뒤에 도착한 메시지는 항상
--     경계 뒤 = 미읽음·재표시 대상이다. null 을 처리 시점의 최신 메시지로 대체하지 않는다.
--   - 경계는 앞으로만 이동한다(오래된 요청이 경계를 뒤로 물리지 않음).
--   - 요청 식별자(최근 20개 기억): 이미 처리한 식별자의 재전송은 상태를 바꾸지 않고 현재 상태만 돌려준다
--     (새 문의로 다시 표시한 뒤 재전송돼도 다시 숨기지 않음). 새 식별자의 요청은 사용자의 새 숨기기 동작이다.
-- * 잠금 순서(033 계약 유지): 숨기기 = 방 행(4) → 숨김 행(5), create = 1→2→3→4→5(숨김 해제), send·정리·읽음은 숨김 행을 잠그지 않는다.
--
-- 오류 코드: PI003 잘못된 입력(방에 속하지 않는 메시지 ID 포함), PI004 대화 없음/참여자 아님/만료
-- 권한: 새 테이블·함수 모두 service_role 전용. 이 파일은 033 이후에 적용합니다.
-- =============================================================================

create table if not exists public.property_inquiry_thread_hides (
  thread_id uuid not null references public.property_inquiry_threads (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  hidden boolean not null default true,
  hidden_at timestamptz not null default now(),
  -- 숨긴 시점에 화면에서 확인한 마지막 메시지. 메시지가 없던 방은 '-infinity' + 영(zero) UUID.
  boundary_at timestamptz not null default '-infinity',
  boundary_message_id uuid not null default '00000000-0000-0000-0000-000000000000',
  -- 최근 처리한 숨기기 요청 식별자(최대 20개) — 같은 요청 재전송이 상태를 뒤집지 않게 한다
  request_ids text[] not null default '{}',
  primary key (thread_id, user_id)
);

create index if not exists property_inquiry_thread_hides_user_idx
  on public.property_inquiry_thread_hides (user_id, hidden);

alter table public.property_inquiry_thread_hides enable row level security;
revoke all on table public.property_inquiry_thread_hides from anon, authenticated;
grant all on table public.property_inquiry_thread_hides to service_role;

-- 숨기기 — 요청 단위로 멱등.
--   p_seen_message_id : 클라이언트가 목록 스냅샷에서 실제로 본 마지막 메시지(빈 방이면 null = "본 메시지 없음").
--                       null 을 처리 시점의 최신 메시지로 바꾸지 않는다 — 아직 보지 못한 새 수신을 숨기지 않기 위해서다.
--   p_request_id      : 요청 식별자(재전송 판별). 이미 처리한 식별자는 상태를 바꾸지 않고 현재 상태만 돌려준다
--                       (새 문의로 다시 표시한 뒤 같은 요청이 재전송돼도 다시 숨기지 않는다). 최근 20개만 기억한다.
-- 결과: hidden(지금 내 목록에서 실제로 숨겨졌는지), unread_count(경계 뒤 미읽음), replayed(재전송 여부)
create or replace function public.hide_property_inquiry(
  p_actor uuid,
  p_thread_id uuid,
  p_seen_message_id uuid,
  p_request_id text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_thread public.property_inquiry_threads%rowtype;
  v_at timestamptz;
  v_id uuid;
  v_h public.property_inquiry_thread_hides%rowtype;
  v_cutoff timestamptz := public.property_inquiry_retention_cutoff();
  v_replayed boolean := false;
  v_hidden boolean;
  v_unread bigint;
begin
  if p_actor is null or p_thread_id is null
     or p_request_id is null or p_request_id !~ '^[A-Za-z0-9_-]{8,64}$' then
    raise exception 'invalid_hide' using errcode = 'PI003';
  end if;

  -- send 와 같은 방 행 잠금 — 경계 판정과 새 메시지 기록이 서로 엇갈리지 않는다
  select * into v_thread
  from public.property_inquiry_threads
  where id = p_thread_id
  for update;
  if not found or p_actor not in (v_thread.customer_owner_id, v_thread.property_owner_id)
     or v_thread.last_message_at < v_cutoff then
    raise exception 'thread_not_found' using errcode = 'PI004';
  end if;

  if p_seen_message_id is not null then
    select m.created_at, m.id into v_at, v_id
    from public.property_inquiry_messages m
    where m.id = p_seen_message_id and m.thread_id = p_thread_id;
    if not found then
      raise exception 'invalid_hide' using errcode = 'PI003';
    end if;
  else
    -- 본 메시지 없음 — 처리 시점의 최신 메시지로 대체하지 않는다
    v_at := '-infinity';
    v_id := '00000000-0000-0000-0000-000000000000';
  end if;

  select * into v_h
  from public.property_inquiry_thread_hides
  where thread_id = p_thread_id and user_id = p_actor
  for update;

  if found and p_request_id = any (v_h.request_ids) then
    v_replayed := true;
  else
    insert into public.property_inquiry_thread_hides as h
      (thread_id, user_id, hidden, hidden_at, boundary_at, boundary_message_id, request_ids)
    values (p_thread_id, p_actor, true, now(), v_at, v_id, array[p_request_id])
    on conflict (thread_id, user_id) do update
    set hidden = true,
        hidden_at = now(),
        -- 경계는 앞으로만 이동한다(오래된 요청이 뒤로 물리지 않음)
        boundary_at = case when (excluded.boundary_at, excluded.boundary_message_id) > (h.boundary_at, h.boundary_message_id)
                           then excluded.boundary_at else h.boundary_at end,
        boundary_message_id = case when (excluded.boundary_at, excluded.boundary_message_id) > (h.boundary_at, h.boundary_message_id)
                                   then excluded.boundary_message_id else h.boundary_message_id end,
        request_ids = (h.request_ids || p_request_id)[greatest(1, cardinality(h.request_ids) + 1 - 19):]
    returning h.* into v_h;
  end if;

  -- 경계 뒤 상대 메시지가 있으면 방은 계속 보이고 그 메시지는 미읽음이다(요청 처리와 겹친 새 수신 포함)
  select count(*) into v_unread
  from public.property_inquiry_messages m
  where m.thread_id = p_thread_id
    and m.created_at >= v_cutoff
    and m.sender_id <> p_actor
    and (m.created_at, m.id) > (v_h.boundary_at, v_h.boundary_message_id)
    and not exists (
      select 1 from public.property_inquiry_message_reads r
      where r.user_id = p_actor and r.message_id = m.id
    );
  select v_h.hidden and not exists (
    select 1 from public.property_inquiry_messages m
    where m.thread_id = p_thread_id
      and m.created_at >= v_cutoff
      and m.sender_id <> p_actor
      and (m.created_at, m.id) > (v_h.boundary_at, v_h.boundary_message_id)
  ) into v_hidden;

  return jsonb_build_object('hidden', v_hidden, 'unread_count', v_unread, 'replayed', v_replayed);
end;
$$;

-- 방 목록 — 033 과 같고, 숨긴 방(경계 뒤 상대 메시지가 없는 것)을 페이지 처리 전에 제외한다.
create or replace function public.list_property_inquiries(
  p_user uuid,
  p_limit integer,
  p_after_closed boolean default null,
  p_after_at timestamptz default null,
  p_after_id uuid default null
)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with mine as (
    select t.*,
           public.property_inquiry_is_closed(l.customer_owner_id, l.customer_id, l.property_owner_id, l.property_id) as closed
    from public.property_inquiry_threads t
    left join public.property_inquiry_thread_links l on l.thread_id = t.id
    left join public.property_inquiry_thread_hides h on h.thread_id = t.id and h.user_id = p_user
    where p_user is not null
      and p_user in (t.customer_owner_id, t.property_owner_id)
      and t.last_message_at >= public.property_inquiry_retention_cutoff()
      and (
        h.thread_id is null
        or h.hidden is false
        or exists (
          select 1 from public.property_inquiry_messages m
          where m.thread_id = t.id
            and m.sender_id <> p_user
            and m.created_at >= public.property_inquiry_retention_cutoff()
            and (m.created_at, m.id) > (h.boundary_at, h.boundary_message_id)
        )
      )
  ), ranked as (
    select m.*, row_number() over (order by m.closed, m.last_message_at desc, m.id desc) as rn
    from mine m
    where p_after_closed is null
       or m.closed > p_after_closed
       or (m.closed = p_after_closed
           and (m.last_message_at < p_after_at
                or (m.last_message_at = p_after_at and m.id < p_after_id)))
  ), lim as (
    select least(greatest(coalesce(p_limit, 30), 1), 100) as n
  )
  select jsonb_build_object(
    'threads', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id,
        'customer_owner_id', r.customer_owner_id,
        'property_owner_id', r.property_owner_id,
        'initiator_kind', r.initiator_kind,
        'initiator_id', r.initiator_id,
        'target_summary', r.target_summary,
        'last_message_id', r.last_message_id,
        'last_message_sender_id', r.last_message_sender_id,
        'last_message_body', r.last_message_body,
        'last_message_at', r.last_message_at,
        'created_at', r.created_at,
        'closed', r.closed
      ) order by r.rn)
      from ranked r, lim where r.rn <= lim.n), '[]'::jsonb),
    'has_more', (select count(*) from ranked) > (select n from lim)
  )
$$;

-- 읽음 저장 — 033 과 같고 반환하는 unread_count 에 숨김 경계를 반영한다.
create or replace function public.mark_property_inquiry_read(
  p_actor uuid,
  p_thread_id uuid,
  p_message_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_thread public.property_inquiry_threads%rowtype;
  v_ids uuid[];
  v_found integer;
  v_marked integer;
  v_unread bigint;
  v_cutoff timestamptz := public.property_inquiry_retention_cutoff();
begin
  if p_actor is null or p_thread_id is null or p_message_ids is null
     or cardinality(p_message_ids) not between 1 and 100 then
    raise exception 'invalid_read' using errcode = 'PI003';
  end if;

  -- 방 행을 공유 잠금한다 — 같은 순간의 정리(for update skip locked)는 이 방을 건너뛰어, 읽음 저장 중에
  -- 방·메시지가 지워져 외래키 오류(500)가 나거나 정리와 교착하지 않는다(다음 정리 때 처리).
  select * into v_thread
  from public.property_inquiry_threads
  where id = p_thread_id
  for share;
  if not found or p_actor not in (v_thread.customer_owner_id, v_thread.property_owner_id)
     or v_thread.last_message_at < v_cutoff then
    raise exception 'thread_not_found' using errcode = 'PI004';
  end if;

  select coalesce(array_agg(distinct x), '{}') into v_ids from unnest(p_message_ids) as x;

  -- 이 방의 만료되지 않은 메시지만 대상으로 잠근다(정리가 그 행을 건너뜀). 만료·정리로 사라졌거나 이 방 소속이 아닌 ID 는
  -- 오류로 막지 않고 건너뛴다 — 한 ID 때문에 같은 요청의 정상 메시지 읽음이 계속 실패하지 않게 한다(존재 여부는 알리지 않음).
  -- 종료된 방도 열람이므로 읽음은 허용한다.
  select count(*) into v_found
  from (
    select m.id
    from public.property_inquiry_messages m
    where m.thread_id = p_thread_id and m.id = any (v_ids) and m.created_at >= v_cutoff
    for share
  ) locked;

  insert into public.property_inquiry_message_reads (user_id, message_id, thread_id)
  select p_actor, m.id, m.thread_id
  from public.property_inquiry_messages m
  where m.thread_id = p_thread_id
    and m.id = any (v_ids)
    and m.created_at >= v_cutoff
    and m.sender_id <> p_actor
  on conflict (user_id, message_id) do nothing;
  get diagnostics v_marked = row_count;

  select count(*) into v_unread
  from public.property_inquiry_messages m
  left join public.property_inquiry_thread_hides h
    on h.thread_id = m.thread_id and h.user_id = p_actor
  where m.thread_id = p_thread_id
    and m.created_at >= v_cutoff
    and m.sender_id <> p_actor
    and (h.thread_id is null or (m.created_at, m.id) > (h.boundary_at, h.boundary_message_id))
    and not exists (
      select 1 from public.property_inquiry_message_reads r
      where r.user_id = p_actor and r.message_id = m.id
    );

  return jsonb_build_object('marked', v_marked, 'unread_count', v_unread, 'skipped', cardinality(v_ids) - v_found);
end;
$$;

-- 미읽음 집계 — 033 과 같고 숨김 경계 이하 메시지는 제외한다(읽음 기록은 만들지 않음). 숨긴 방도 경계 뒤 새 메시지는 센다.
create or replace function public.property_inquiry_unread_counts(
  p_user uuid,
  p_thread_ids uuid[] default null
)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with per_thread as (
    select m.thread_id, count(*)::bigint as unread_count
    from public.property_inquiry_messages m
    join public.property_inquiry_threads t on t.id = m.thread_id
    left join public.property_inquiry_thread_hides h on h.thread_id = m.thread_id and h.user_id = p_user
    where p_user is not null
      and p_user in (t.customer_owner_id, t.property_owner_id)
      and t.last_message_at >= public.property_inquiry_retention_cutoff()
      and m.created_at >= public.property_inquiry_retention_cutoff()
      and (p_thread_ids is null or m.thread_id = any (p_thread_ids))
      and m.sender_id <> p_user
      and (h.thread_id is null or (m.created_at, m.id) > (h.boundary_at, h.boundary_message_id))
      and not exists (
        select 1 from public.property_inquiry_message_reads r
        where r.user_id = p_user and r.message_id = m.id
      )
    group by m.thread_id
  )
  select jsonb_build_object(
    'total', coalesce(sum(unread_count), 0)::bigint,
    'threads', coalesce(
      jsonb_agg(
        jsonb_build_object('thread_id', thread_id, 'unread_count', unread_count)
        order by thread_id
      ),
      '[]'::jsonb
    )
  )
  from per_thread
$$;

-- 새 문의 — 033 과 같고, 기존 방을 재사용하는 정상 문의가 성공하면 본인의 숨김을 푼다.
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
  v_last timestamptz;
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
  -- 계정 잠금(send 와 같은 키)을 방 행보다 먼저 잡는다 — 같은 계정의 진행 중 send 가 계정 잠금을 쥔 채 이 방 행을 기다리고
  -- 이 create 는 방 행을 쥔 채 계정 잠금을 기다리는 교착을 막는다. 속도 제한(send 안)은 그대로 유지된다.
  perform pg_advisory_xact_lock(hashtextextended('property_inquiry_rate:' || p_actor::text, 0));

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

  -- 보관 기간이 지난 기존 방은 새로 시작한다(만료된 대화를 되살리지 않는다; 링크·메시지·읽음은 cascade 삭제)
  -- 기존 방 행을 잠그고(정리의 skip locked 는 이 방을 건너뛴다) 그 시점의 상태로 판단한다.
  -- 링크 조회 뒤 정리가 방을 지웠다면(잠금 대기 끝에 행이 없음) 사라진 방 ID 를 돌려주지 않고 새 방을 만든다.
  if v_thread_id is not null then
    select last_message_at into v_last
    from public.property_inquiry_threads
    where id = v_thread_id
    for update;
    if not found then
      v_thread_id := null;
    elsif v_last < public.property_inquiry_retention_cutoff() then
      delete from public.property_inquiry_threads where id = v_thread_id;
      v_thread_id := null;
    end if;
  end if;

  -- 034: 본인이 정상적으로 새 문의를 시작하면 내 숨김을 푼다(경계는 유지 — 숨기기 전 메시지는 미읽음으로 돌아오지 않는다).
  -- 최초 메시지가 실패하면 이 갱신도 함께 롤백된다. 상대방의 숨김은 건드리지 않는다.
  if v_thread_id is not null then
    update public.property_inquiry_thread_hides
    set hidden = false
    where thread_id = v_thread_id and user_id = p_actor and hidden;
  end if;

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

revoke all on function public.hide_property_inquiry(uuid, uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.list_property_inquiries(uuid, integer, boolean, timestamptz, uuid) from public, anon, authenticated;
revoke all on function public.mark_property_inquiry_read(uuid, uuid, uuid[]) from public, anon, authenticated;
revoke all on function public.property_inquiry_unread_counts(uuid, uuid[]) from public, anon, authenticated;
revoke all on function public.create_property_inquiry(uuid, text, text, text, uuid, jsonb, jsonb, jsonb, text, text) from public, anon, authenticated;

grant execute on function public.hide_property_inquiry(uuid, uuid, uuid, text) to service_role;
grant execute on function public.list_property_inquiries(uuid, integer, boolean, timestamptz, uuid) to service_role;
grant execute on function public.mark_property_inquiry_read(uuid, uuid, uuid[]) to service_role;
grant execute on function public.property_inquiry_unread_counts(uuid, uuid[]) to service_role;
grant execute on function public.create_property_inquiry(uuid, text, text, text, uuid, jsonb, jsonb, jsonb, text, text) to service_role;

-- =============================================================================
-- SQL 검증 기준 (적용 전 격리 DB 에서 Codex 가 확인)
--  1. 숨기기: 방·메시지·읽음 기록·상대 목록은 그대로. 같은 요청 식별자 재전송은 멱등(상태 불변, replayed=true, 재문의로 푼 숨김을 되돌리지 않음),
--     오래된 seen ID 의 새 식별자 요청도 경계를 뒤로 물리지 않는다. seen=null 은 빈 방의 '본 메시지 없음'(경계 -infinity)이며 최신 메시지로 대체되지 않는다.
--  2. 숨긴 방은 list 에서 페이지 처리 전에 제외(limit 경계에서 누락·빈 페이지 없음)되고 unread_counts 합계도 일치한다.
--  3. 숨긴 뒤 상대 새 메시지 → 방이 다시 보이고 미읽음은 새 메시지만 센다(경계 이전은 읽음 기록 없이 제외).
--     본인이 보낸 메시지만으로는 다시 보이지 않는다. 상대의 숨김과 독립이다.
--  4. 본인 정상 신규 문의(기존 방 재사용)는 hidden=false 로 되돌리되 경계는 유지한다. 첫 메시지 실패(속도 제한 등) 시 숨김도 유지(롤백).
--  5. 동시성: (a) 정상 마지막 ID 의 hide 와 상대 send 동시 — 어느 순서든 새 메시지가 보이고 미읽음 1, (b) 빈 방에서 seen=null hide 와
--     상대 첫 메시지 동시 — 두 도착 순서 모두 방이 보이고 미읽음 1. (c) hide·send·create·mark_read·cleanup 동시 25건 교착(40P01) 없음.
--  6. 30일 만료·방 삭제(033 정리 포함) 시 숨김 행이 cascade 로 사라진다. 만료 방은 hide 가 PI004. 다른 방의 메시지 ID 는 PI003.
--  7. 두 계정 격리: 다른 계정의 숨김이 내 list/unread 에 영향 없음. authenticated/anon 은 새 테이블·함수 접근 거부.
--  8. 033 의 종료 판정(closed)·PI005·계정별 속도 제한·정리 동작이 변하지 않는다(send/cleanup/is_closed 는 이 파일이 바꾸지 않는다).
-- =============================================================================
