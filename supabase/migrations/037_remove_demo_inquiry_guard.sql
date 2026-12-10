-- 037: 체험(demo) 샘플 폐지 — create_property_inquiry 의 'demo_' 제외 조건만 제거한다 (8-24-2).
--
-- !! 적용 순서(운영) !!
--   1) 시드 생성 서버(구버전)가 이미 내려갔고 새 코드(8-24-1)가 배포된 상태
--   2) 036 의 retire_demo_data(false) 로 건수 검토 → 사용자 승인 → retire_demo_data(true) 로 정리, held_* 가 모두 0 인지 확인
--   3) 그 다음에 이 037 을 적용한다. 정리 전에 적용하면 기존 샘플 행이 실제 문의 대상이 될 수 있다.
-- 034 의 최신 정의를 그대로 보존하고(권한·잠금·검증 동일) 위 한 조건만 제거했다. 001~036 원본은 수정하지 않는다.
-- profiles.demo_seed_version 컬럼은 이 파일에서 지우지 않는다(구버전 서버·스크립트 참조가 모두 사라진 뒤 별도 승인 후 제거).

-- 새 문의 — 034 와 같고, 체험(demo_) 행 제외 조건만 제거한다(8-24).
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
     or (v_p.payload ->> 'contractCompleted') = 'true' then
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

revoke all on function public.create_property_inquiry(uuid, text, text, text, uuid, jsonb, jsonb, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.create_property_inquiry(uuid, text, text, text, uuid, jsonb, jsonb, jsonb, text, text) to service_role;

-- 검증 기준: 034 의 SQL 검증 기준 1~8 이 그대로 통과하고, id 가 'demo_' 로 시작하는 일반 행도 정상 조건이면 문의가 만들어진다.
