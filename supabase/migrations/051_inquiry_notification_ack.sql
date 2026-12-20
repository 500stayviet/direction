-- 2-D4 격리용. 050의 수신자별 순번과 RLS를 그대로 사용한다.
-- 048과 같은 참여자·수명·숨김 경계. 영수증은 별도로 유지하고 확인 키에는 본문을 넣지 않는다.
create function public.inquiry_notification_events(p_user uuid, p_thread_ids uuid[])
returns table (thread_id uuid, message_id uuid, event_key text, viewed boolean, ack_seq bigint)
language sql stable security invoker set search_path = pg_catalog, public as $$
  select m.thread_id, m.id, k.event_key, r.message_id is not null, a.seq
  from public.property_inquiry_messages m
  join public.property_inquiry_threads t on t.id = m.thread_id
  cross join lateral (
    select 'chat:' || m.thread_id::text || '@' ||
      to_char(m.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || '|' || m.id::text as event_key
  ) k
  left join public.property_inquiry_thread_hides h on h.thread_id = m.thread_id and h.user_id = p_user
  left join public.property_inquiry_message_reads r on r.message_id = m.id and r.user_id = p_user
  left join public.alert_acknowledgements a on a.user_id = p_user and a.kind = 'chat' and a.event_key = k.event_key
  where p_user in (t.customer_owner_id, t.property_owner_id)
    and t.last_message_at >= public.property_inquiry_retention_cutoff()
    and m.created_at >= public.property_inquiry_retention_cutoff()
    and m.sender_id <> p_user
    and (p_thread_ids is null or m.thread_id = any(p_thread_ids))
    and (h.thread_id is null or (m.created_at, m.id) > (h.boundary_at, h.boundary_message_id))
$$;

-- 같은 수라도 중간에 구성이 바뀐 페이지를 이어 붙이지 않도록 전체 정렬 집합의 버전을 함께 반환한다.
create function public.inquiry_notification_page(p_user uuid, p_thread_ids uuid[], p_offset integer)
returns jsonb language sql stable security invoker set search_path = pg_catalog, public as $$
  with unread as materialized (
    select event_key collate "C" as k from public.inquiry_notification_events(p_user, p_thread_ids)
    where not viewed and ack_seq is null
  )
  select jsonb_build_object(
    'total', count(*),
    'version', md5(coalesce(string_agg(k, ',' order by k), '')),
    'keys', array(select k from unread order by k limit 250 offset p_offset)
  ) from unread
$$;

-- 049의 참여·숨김·메시지 위치 검사. 실제로 열람한 유효 수신 건도 같은 확인으로 합친다.
-- 수동 확인은 이 함수만 호출하며 영수증 테이블에는 쓰지 않는다.
create function public.ack_inquiry_notifications(p_user uuid, p_keys text[])
returns jsonb language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  v_threads uuid[];
  v_event record;
  v_seq bigint;
  v_results jsonb := '[]';
begin
  if p_user is null or p_keys is null or cardinality(p_keys) not between 1 and 100
     or exists (select from unnest(p_keys) k where k is null or k !~ '^chat:[0-9a-f-]{36}@[0-9T:Z.-]{27}[|][0-9a-f-]{36}$') then
    raise exception 'invalid input' using errcode = 'PA001';
  end if;
  select array_agg(distinct substring(k from 6 for 36)::uuid) into v_threads from unnest(p_keys) k;
  perform 1 from public.property_inquiry_threads t
    where t.id = any(v_threads) and p_user in (t.customer_owner_id, t.property_owner_id)
    order by t.id for share;

  insert into public.alert_ack_cursors(user_id) values (p_user) on conflict (user_id) do nothing;
  perform 1 from public.alert_ack_cursors c where c.user_id = p_user for update;

  for v_event in
    select k, e.ack_seq, e.message_id
    from (select distinct unnest(p_keys) as k) requested
    left join public.inquiry_notification_events(p_user, v_threads) e on e.event_key = k
    order by k
  loop
    v_seq := v_event.ack_seq;
    if v_event.message_id is not null and v_seq is null then
      update public.alert_ack_cursors set last_seq = last_seq + 1
        where user_id = p_user returning last_seq into v_seq;
      insert into public.alert_acknowledgements(user_id, kind, event_key, seq)
        values (p_user, 'chat', v_event.k, v_seq);
    end if;
    v_results := v_results || jsonb_build_object('key', v_event.k, 'seq', v_seq, 'result',
      case when v_seq is null then 'rejected' when v_event.ack_seq is null then 'acked' else 'duplicate' end);
  end loop;
  return v_results;
end;
$$;

-- 실제 화면 열람 전용. 기존 034가 검증·저장한 요청 ID만 같은 트랜잭션에서 확인한다.
create function public.mark_inquiry_read_and_ack(p_actor uuid, p_thread_id uuid, p_message_ids uuid[])
returns jsonb language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  v_result jsonb;
  v_keys text[];
  v_unread bigint;
begin
  v_result := public.mark_property_inquiry_read(p_actor, p_thread_id, p_message_ids);
  select array_agg(event_key) into v_keys
    from public.inquiry_notification_events(p_actor, array[p_thread_id])
    where viewed and message_id = any(p_message_ids);
  if v_keys is not null then
    perform public.ack_inquiry_notifications(p_actor, v_keys);
  end if;
  select count(*) into v_unread from public.inquiry_notification_events(p_actor, array[p_thread_id])
    where not viewed and ack_seq is null;
  return v_result || jsonb_build_object('unread_count', v_unread);
end;
$$;

-- 숨김과 경계 뒤 남은 알림 수를 같은 트랜잭션에서 돌려준다. 숨김 자체는 확인을 만들지 않는다.
create function public.hide_inquiry_with_notification_count(
  p_actor uuid, p_thread_id uuid, p_seen_message_id uuid, p_request_id text
)
returns jsonb language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  v_result jsonb;
  v_unread bigint;
begin
  v_result := public.hide_property_inquiry(p_actor, p_thread_id, p_seen_message_id, p_request_id);
  select count(*) into v_unread from public.inquiry_notification_events(p_actor, array[p_thread_id])
    where not viewed and ack_seq is null;
  return v_result || jsonb_build_object('unread_count', v_unread);
end;
$$;

revoke all on function public.hide_inquiry_with_notification_count(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.hide_inquiry_with_notification_count(uuid, uuid, uuid, text) to service_role;

revoke all on function public.inquiry_notification_events(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.inquiry_notification_events(uuid, uuid[]) to service_role;

revoke all on function public.inquiry_notification_page(uuid, uuid[], integer) from public, anon, authenticated;
grant execute on function public.inquiry_notification_page(uuid, uuid[], integer) to service_role;

revoke all on function public.ack_inquiry_notifications(uuid, text[]) from public, anon, authenticated;
grant execute on function public.ack_inquiry_notifications(uuid, text[]) to service_role;

revoke all on function public.mark_inquiry_read_and_ack(uuid, uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.mark_inquiry_read_and_ack(uuid, uuid, uuid[]) to service_role;
