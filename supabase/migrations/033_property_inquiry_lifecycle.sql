-- =============================================================================
-- 033: 문의 채팅 거래 종료·30일 보관 정책   ※ 미적용 — Codex 검수 후 적용
--
-- 정책
-- * 거래 종료 = 대화의 원본 고객·매물(030 의 서버 전용 링크) 중 하나가 계약완료·삭제·존재하지 않음.
--   종료는 즉시 삭제가 아니다 — 기존 대화는 열람만(새 메시지 거부 PI005). 둘 다 진행 중으로 복구되면 남아 있는 방만
--   다시 전송 가능(종료 여부는 저장하지 않고 항상 현재 상태로 판정). 입주·임대희망 날짜는 조건이 아니다.
--   공유(network_shared) 해제만으로는 기존 채팅을 막지 않는다(신규 문의 생성 기준은 030 그대로).
-- * 보관: 메시지는 작성 후 30일, 방은 마지막 대화(메시지 없는 방은 생성일) 후 30일이 지나면 삭제 대상.
--   경계: created_at/last_message_at < now() - 30일 이면 만료(정확히 30일은 유지). 종료된 방도 같은 기준.
--   조회·목록·미읽음 집계는 정리 전에도 만료분을 보여주지 않는다. 복구해도 만료분은 되살리지 않는다.
-- * 정리: cleanup_property_inquiries(batch) — 제한 배치, 재실행 안전, 동시 실행 방지, 건수만 반환. 읽음 기록·링크는 cascade.
--
-- ※ 적용 전제: cron(INQUIRY_CLEANUP_ENABLED) OFF 는 "정기 삭제"만 멈춘다. 이 파일을 적용하는 것만으로도 만료된 대화가 조회에서
--   사라지고(복구 불가로 취급) 새 문의 시 만료된 기존 방이 삭제된다. 따라서 법정 보존 대상·백업 정책을 운영자가 확인하기 전에는
--   033 자체를 적용하지 않는다.
--
-- 잠금 획득 순서(교착 방지 계약) — 모든 함수가 이 순서를 따른다:
--   1) 쌍 advisory lock(create 만)  2) 계정 advisory lock('property_inquiry_rate:<계정>', send·create)
--   3) 원본 고객·매물 행 for share  4) 방 행 for update/share  5) 메시지·읽음 행
--   * send  : 2 → 4(for update) → 3 → 5.  create: 1 → 2 → 3 → 4(기존 방 for update) → send(2·4·3 는 같은 트랜잭션 안에서 이미 보유).
--     (create 가 방 행을 잡은 뒤 계정 잠금을 기다리는 역순을 만들지 않기 위해 create 가 2 를 먼저 잡는다.)
--     3(share)과 4 는 서로 다른 잠금 종류라 send(4→3)와 create(3→4)가 엇갈려도 기다림 고리가 생기지 않는다(고객·매물 행은 share 끼리 호환).
--   * 정리·읽음: 정리는 방·메시지를 for update skip locked 로만 잡아 기다리지 않는다. 읽음은 4(share) → 5(share).
--
-- 이 파일은 030 의 send/create RPC 와 032 의 읽음·집계 RPC 를 create or replace 로 갱신한다(030~032 원본 파일은 불변).
-- 오류 코드(SQLSTATE) 추가: PI005 거래 종료(새 메시지 불가)
-- 권한: 새 함수는 service_role 만 실행. 테이블 권한은 바꾸지 않는다. 030·031·032 이후에 적용합니다.
-- =============================================================================

create index if not exists property_inquiry_messages_created_idx
  on public.property_inquiry_messages (created_at);
create index if not exists property_inquiry_threads_last_message_idx
  on public.property_inquiry_threads (last_message_at);

-- 보관 기준 시각 — 이보다 이전이면 만료
create or replace function public.property_inquiry_retention_cutoff()
returns timestamptz
language sql
stable
set search_path = pg_catalog, public
as $$ select now() - interval '30 days' $$;

-- 거래 종료 판정(원본 고객·매물의 현재 상태) — 하나라도 삭제·계약완료·없음이면 true
create or replace function public.property_inquiry_is_closed(
  p_cust_owner uuid, p_cust_id text, p_prop_owner uuid, p_prop_id text
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select not (
    exists (
      select 1 from public.customers c
      where c.user_id = p_cust_owner and c.id = p_cust_id
        and c.deleted_at is null
        and coalesce(c.payload ->> 'contractCompleted', '') <> 'true'
    )
    and exists (
      select 1 from public.listed_properties p
      where p.user_id = p_prop_owner and p.id = p_prop_id
        and p.deleted_at is null
        and coalesce(p.payload ->> 'contractCompleted', '') <> 'true'
    )
  )
$$;

-- 한 방의 종료 여부(링크가 없으면 확인할 수 없으므로 종료로 본다)
create or replace function public.property_inquiry_thread_closed(p_thread_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select coalesce(
    (select public.property_inquiry_is_closed(l.customer_owner_id, l.customer_id, l.property_owner_id, l.property_id)
     from public.property_inquiry_thread_links l where l.thread_id = p_thread_id),
    true)
$$;

-- 방 목록 — 진행 중 방이 위, 종료된 방이 아래(페이지 경계를 넘어도 유지). 각 구역 안은 최근 대화 순.
--   키셋: (closed, last_message_at desc, id desc). 만료된 방은 제외. 단일 jsonb 로 반환(행 제한 무관).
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
    where p_user is not null
      and p_user in (t.customer_owner_id, t.property_owner_id)
      and t.last_message_at >= public.property_inquiry_retention_cutoff()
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
  where m.thread_id = p_thread_id
    and m.created_at >= v_cutoff
    and m.sender_id <> p_actor
    and not exists (
      select 1 from public.property_inquiry_message_reads r
      where r.user_id = p_actor and r.message_id = m.id
    );

  return jsonb_build_object('marked', v_marked, 'unread_count', v_unread, 'skipped', cardinality(v_ids) - v_found);
end;
$$;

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
    where p_user is not null
      and p_user in (t.customer_owner_id, t.property_owner_id)
      and t.last_message_at >= public.property_inquiry_retention_cutoff()
      and m.created_at >= public.property_inquiry_retention_cutoff()
      and (p_thread_ids is null or m.thread_id = any (p_thread_ids))
      and m.sender_id <> p_user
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
  v_link public.property_inquiry_thread_links%rowtype;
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
  -- 보관 기간(마지막 대화·생성 후 30일)이 지난 방은 정리 대상이라 없는 방과 같다
  if v_thread.last_message_at < public.property_inquiry_retention_cutoff() then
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

  -- 거래 종료(둘 중 하나가 계약완료·삭제·없음)면 새 메시지를 받지 않는다(열람만).
  -- 원본 행을 공유 잠금해 전송 판정 시점의 상태를 고정한다(동시 종료는 이 잠금 뒤에 반영).
  -- 공유(network_shared) 해제만으로는 막지 않는다.
  select * into v_link from public.property_inquiry_thread_links where thread_id = p_thread_id;
  perform 1 from public.customers
    where user_id = v_link.customer_owner_id and id = v_link.customer_id for share;
  perform 1 from public.listed_properties
    where user_id = v_link.property_owner_id and id = v_link.property_id for share;
  if public.property_inquiry_is_closed(
       v_link.customer_owner_id, v_link.customer_id, v_link.property_owner_id, v_link.property_id) then
    raise exception 'thread_closed' using errcode = 'PI005';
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

-- 정리 — 만료된 방(마지막 대화 30일 경과)과 살아 있는 방의 만료 메시지를 제한 배치로 삭제한다.
--   * 동시 실행은 하나만(advisory try lock, 못 잡으면 skipped), 같은 요청 재실행은 안전(이미 지운 것은 대상 아님)
--   * 전송 중인 방은 skip locked 로 건너뛴다(다음 실행에서 처리). 읽음 기록·링크는 cascade.
--   * 삭제 건수만 돌려준다(본문·계정 정보 없음). 마지막 메시지 요약은 방 행에 있고, 살아 있는 방의 마지막 메시지는
--     가장 최신이라 만료되지 않으므로 정리 뒤에도 일관된다.
create or replace function public.cleanup_property_inquiries(p_batch integer default 1000)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_batch integer := least(greatest(coalesce(p_batch, 1000), 1), 5000);
  v_cutoff timestamptz := public.property_inquiry_retention_cutoff();
  v_threads integer := 0;
  v_messages integer := 0;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('property_inquiry_cleanup', 0)) then
    return jsonb_build_object('skipped', true, 'threads_deleted', 0, 'messages_deleted', 0, 'batch', v_batch);
  end if;

  with doomed as (
    select id from public.property_inquiry_threads
    where last_message_at < v_cutoff
    order by last_message_at
    limit v_batch
    for update skip locked
  )
  delete from public.property_inquiry_threads t using doomed d where t.id = d.id;
  get diagnostics v_threads = row_count;

  with doomed as (
    select m.id from public.property_inquiry_messages m
    where m.created_at < v_cutoff
    order by m.created_at
    limit v_batch
    for update skip locked
  )
  delete from public.property_inquiry_messages m using doomed d where m.id = d.id;
  get diagnostics v_messages = row_count;

  return jsonb_build_object(
    'skipped', false,
    'threads_deleted', v_threads,
    'messages_deleted', v_messages,
    'batch', v_batch
  );
end;
$$;

revoke all on function public.property_inquiry_retention_cutoff() from public, anon, authenticated;
revoke all on function public.property_inquiry_is_closed(uuid, text, uuid, text) from public, anon, authenticated;
revoke all on function public.property_inquiry_thread_closed(uuid) from public, anon, authenticated;
revoke all on function public.list_property_inquiries(uuid, integer, boolean, timestamptz, uuid) from public, anon, authenticated;
revoke all on function public.cleanup_property_inquiries(integer) from public, anon, authenticated;
revoke all on function public.send_property_inquiry_message(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.create_property_inquiry(uuid, text, text, text, uuid, jsonb, jsonb, jsonb, text, text) from public, anon, authenticated;
revoke all on function public.mark_property_inquiry_read(uuid, uuid, uuid[]) from public, anon, authenticated;
revoke all on function public.property_inquiry_unread_counts(uuid, uuid[]) from public, anon, authenticated;

grant execute on function public.property_inquiry_retention_cutoff() to service_role;
grant execute on function public.property_inquiry_is_closed(uuid, text, uuid, text) to service_role;
grant execute on function public.property_inquiry_thread_closed(uuid) to service_role;
grant execute on function public.list_property_inquiries(uuid, integer, boolean, timestamptz, uuid) to service_role;
grant execute on function public.cleanup_property_inquiries(integer) to service_role;
grant execute on function public.send_property_inquiry_message(uuid, uuid, text, text) to service_role;
grant execute on function public.create_property_inquiry(uuid, text, text, text, uuid, jsonb, jsonb, jsonb, text, text) to service_role;
grant execute on function public.mark_property_inquiry_read(uuid, uuid, uuid[]) to service_role;
grant execute on function public.property_inquiry_unread_counts(uuid, uuid[]) to service_role;

-- =============================================================================
-- SQL 검증 기준 (적용 전 격리 DB 에서 Codex 가 확인)
--  1. authenticated/anon 은 새 함수 전부 실행 거부, service_role 만 성공. 새 함수 모두 search_path 고정(보안 정의 함수), 테이블 권한 불변.
--  2. 날짜 경계: 메시지·방이 정확히 30일 전(= cutoff)이면 유지, 1마이크로초 더 오래되면 만료. 방은 마지막 메시지 기준,
--     메시지 없는 방은 생성일 기준. 만료 방은 list/messages/unread/read/send 에서 모두 없는 방처럼 동작(PI004/목록 제외).
--  3. 완료: 고객 또는 매물을 contractCompleted=true 로 바꾸면 send 가 PI005, 목록·메시지 열람은 가능, 읽음 저장 가능.
--     삭제(deleted_at)·행 삭제도 동일. 둘 다 진행 중으로 복구하면 같은 방에서 send 성공(방 데이터 유지).
--  4. 공유 철회(network_shared=false)만으로 send 는 계속 성공한다. 입주·임대희망 날짜 값은 종료에 영향이 없다.
--  5. 동시성: send 와 contractCompleted 변경이 동시에 일어나면, 완료 커밋 뒤에 판정된 전송은 PI005 이고 앞선 전송은 성공한다
--     (행 공유 잠금). send·cleanup 동시 실행에서 교착이 없고, 전송 중인 방은 cleanup 이 건너뛴다(skip locked).
--  6. list_property_inquiries: 진행 중 방이 모두 먼저, 종료 방이 뒤. limit=2 로 페이지를 넘겨도 순서·누락·중복이 없다
--     (closed 경계 포함). has_more 정확, 행 제한과 무관한 단일 jsonb. 남의 방은 나오지 않는다.
--  7. 만료 메시지는 방이 살아 있어도 unread 집계에서 빠지고 mark_read 로 읽음 처리되지 않는다(오류 없이 건너뜀, skipped 로 집계).
--  8. cleanup: 만료 방 삭제 시 메시지·읽음·링크가 cascade 로 사라지고, 살아 있는 방의 만료 메시지만 삭제된다(마지막 메시지 요약 불변).
--     배치 한도(1~5000)를 지키고 재실행해도 안전(두 번째 실행은 0건), 동시 실행은 하나만(다른 쪽 skipped). 건수만 반환.
--  9. create_property_inquiry: 만료된 기존 방은 삭제 후 새 방을 만든다(예전 메시지 미복원). 만료되지 않은 기존 방은 재사용.
-- 14. 교착 회귀(잠금 순서, 두 세션 이상): (a) 같은 계정이 방 T 에 send 하는 동안 다른 세션이 T 가 이미 있는 쌍에 create(첫 메시지 포함),
--     (b) 같은 계정의 서로 다른 방 send 와 create 동시 25건, (c) send 와 create 와 cleanup 동시, (d) mark_read 와 send 와 cleanup 동시,
--     (e) send 와 contractCompleted 변경 동시 — 모두 교착(40P01) 없이 끝나고 계정당 분당 20건·방별 10건 한도, 같은 client_request_id
--     중복(duplicate), 최초 메시지 실패 시 방·링크 롤백, PI005 판정이 030 과 같게 유지된다.
-- 10. 동시성(보완): 정리와 create 가 같은 방을 두고 경합해도 create 는 사라진 방 ID 를 돌려주지 않는다 —
--     정리가 먼저 커밋하면 새 방(링크 unique 충돌 없음), create 가 방 행을 먼저 잠그면 정리가 그 방을 건너뛰고 재사용한다.
--     만료된 방은 create 가 삭제 후 새 방을 만든다(첫 메시지 실패 시 전부 롤백).
-- 11. 읽음 vs 정리: mark_read 중인 방·메시지는 정리가 건너뛰고(다음 실행에서 처리) 외래키 오류·교착이 없다. 요청에 만료·정리로 사라진
--     ID 나 다른 방의 ID 가 섞여도 오류 없이 건너뛰고(skipped 건수) 나머지 정상 메시지는 읽음 처리된다.
-- 12. 정렬 경계: limit=1 로 진행 중→종료 구역 경계, 같은 last_message_at 의 ID 순, 종료↔진행 상태가 페이지 사이에 바뀌는 경우에도
--     목록이 중복·무한 반복 없이 끝나는지(상태 변경 시 일부 방이 한 번 빠지거나 두 번 보일 수 있음은 허용) 확인한다.
-- 13. 030~032 객체 중 이 파일이 바꾸는 것은 send/create/mark/unread 함수뿐이다(테이블·정책 불변).
-- =============================================================================
