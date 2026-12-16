-- 048: 채팅 미읽음 집계에 "각 방의 마지막 유효 수신 미읽음 메시지 위치"를 선택 필드로 추가
--
-- * 034 의 property_inquiry_unread_counts 와 참여자·수명·숨김 경계·읽음·본인 발신 제외 조건이 완전히 같다.
--   (total / threads[].thread_id / threads[].unread_count 계약은 그대로 — 새 필드는 추가만 한다.)
-- * 위치 = (메시지 생성 시각, 메시지 ID) 중 가장 큰 미읽음 수신 메시지.
--   생성 시각은 PostgreSQL 마이크로초 정밀도를 잃지 않도록 UTC 고정 폭 문자열
--   'YYYY-MM-DD"T"HH24:MI:SS.US"Z"' 로 돌려준다(문자열 비교 = 시간 비교).
-- * 기존 읽음으로 1건이 줄고 새 수신으로 1건이 생겨 개수가 같아도 위치는 전진하므로 클라이언트가 새 수신을 감지할 수 있다.
-- * 권한은 034 와 같다(service_role 전용).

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
    select m.thread_id,
           count(*)::bigint as unread_count,
           (array_agg(m.created_at order by m.created_at desc, m.id desc))[1] as last_at,
           (array_agg(m.id order by m.created_at desc, m.id desc))[1] as last_id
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
        jsonb_build_object(
          'thread_id', thread_id,
          'unread_count', unread_count,
          'last_unread_at', to_char(last_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
          'last_unread_message_id', last_id
        )
        order by thread_id
      ),
      '[]'::jsonb
    )
  )
  from per_thread
$$;

revoke all on function public.property_inquiry_unread_counts(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.property_inquiry_unread_counts(uuid, uuid[]) to service_role;
