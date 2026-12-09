-- =============================================================================
-- 032: 외부 협력업체 문의 채팅 — 계정별 읽음 상태·미읽음 집계   ※ 미적용 — Codex 검수 후 적용
--
-- 구조
-- * property_inquiry_message_reads   : (계정, 메시지) 단위 "실제로 확인한" 기록. 멱등(PK)이고
--                                      여러 기기의 요청이 합집합으로 합쳐진다(어느 기기가 먼저 읽어도 같은 결과).
--                                      메시지 단위라 읽지 않은 과거 페이지·나중에 도착한 메시지는 자동 읽음이 되지 않는다.
-- * mark_property_inquiry_read()     : 읽음 저장 — 방 참여자·메시지가 그 방 소속인지·본인 발신 제외를 DB 에서 확인
-- * property_inquiry_unread_counts() : 계정의 전체 합계·방별 미읽음을 단일 jsonb 로 반환(행 제한·페이지와 무관, 선택적으로 방 목록 한정)
--
-- 미읽음 = 내가 받은 메시지(보낸 사람이 나 아님) 중 내 읽음 기록이 없는 것. 본인 발신은 항상 제외.
--
-- 권한: 새 테이블·두 함수 모두 anon/authenticated 에 직접 권한을 주지 않는다(service_role 전용 — 서버 API 로만 사용).
--       030 의 테이블·함수는 수정하지 않는다. 030·031 이후에 적용합니다.
--
-- 오류 코드(SQLSTATE, 030 과 동일): PI003 잘못된 입력(방에 속하지 않는 메시지 포함), PI004 대화 없음/참여자 아님
-- =============================================================================

create table if not exists public.property_inquiry_message_reads (
  user_id uuid not null references auth.users (id) on delete cascade,
  message_id uuid not null references public.property_inquiry_messages (id) on delete cascade,
  thread_id uuid not null references public.property_inquiry_threads (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (user_id, message_id)
);

create index if not exists property_inquiry_message_reads_thread_idx
  on public.property_inquiry_message_reads (user_id, thread_id);

-- 미읽음 집계(보낸 사람·방 기준 스캔)를 돕는다
create index if not exists property_inquiry_messages_thread_sender_idx
  on public.property_inquiry_messages (thread_id, sender_id);

alter table public.property_inquiry_message_reads enable row level security;

drop policy if exists "property_inquiry_message_reads_select_own"
  on public.property_inquiry_message_reads;
create policy "property_inquiry_message_reads_select_own"
  on public.property_inquiry_message_reads for select
  using (auth.uid() = user_id);

revoke all on table public.property_inquiry_message_reads from anon, authenticated;
grant all on table public.property_inquiry_message_reads to service_role;

-- ---------------------------------------------------------------------------
-- 읽음 저장
--   * 참여자가 아니면 PI004(존재 여부를 알리지 않음), 입력이 비었거나 100개 초과면 PI003
--   * 요청한 모든 메시지가 그 방 소속이어야 한다(아니면 PI003 — 다른 방·없는 메시지로 읽음 위조 불가)
--   * 본인 발신 메시지는 저장하지 않는다(애초에 미읽음이 아님). 이미 읽은 메시지는 건너뛴다(멱등)
--   * marked = 이번에 새로 저장된 수, unread_count = 저장 뒤 이 방의 내 미읽음 수
-- ---------------------------------------------------------------------------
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
begin
  if p_actor is null or p_thread_id is null or p_message_ids is null
     or cardinality(p_message_ids) not between 1 and 100 then
    raise exception 'invalid_read' using errcode = 'PI003';
  end if;

  select * into v_thread
  from public.property_inquiry_threads
  where id = p_thread_id;
  if not found or p_actor not in (v_thread.customer_owner_id, v_thread.property_owner_id) then
    raise exception 'thread_not_found' using errcode = 'PI004';
  end if;

  select coalesce(array_agg(distinct x), '{}') into v_ids from unnest(p_message_ids) as x;

  select count(*) into v_found
  from public.property_inquiry_messages
  where thread_id = p_thread_id and id = any (v_ids);
  if v_found <> cardinality(v_ids) then
    raise exception 'message_not_in_thread' using errcode = 'PI003';
  end if;

  insert into public.property_inquiry_message_reads (user_id, message_id, thread_id)
  select p_actor, m.id, m.thread_id
  from public.property_inquiry_messages m
  where m.thread_id = p_thread_id
    and m.id = any (v_ids)
    and m.sender_id <> p_actor
  on conflict (user_id, message_id) do nothing;
  get diagnostics v_marked = row_count;

  select count(*) into v_unread
  from public.property_inquiry_messages m
  where m.thread_id = p_thread_id
    and m.sender_id <> p_actor
    and not exists (
      select 1 from public.property_inquiry_message_reads r
      where r.user_id = p_actor and r.message_id = m.id
    );

  return jsonb_build_object('marked', v_marked, 'unread_count', v_unread);
end;
$$;

-- ---------------------------------------------------------------------------
-- 미읽음 집계 — 전체 합계와 방별 건수를 "한 문장·단일 jsonb 값"으로 돌려준다.
--   행을 여러 개 돌려주면 PostgREST max_rows(기본 1000) 에서 방이 잘려 합계가 틀릴 수 있어,
--   하나의 jsonb 스칼라({total, threads:[{thread_id, unread_count}]})로 반환한다(행 제한 대상 아님).
--   total 과 threads 는 같은 스냅샷에서 계산되므로 항상 일치한다. 내가 참여한 방 중 미읽음이 있는 방만 포함.
--   p_thread_ids 가 null 이면 전체 방, 값이 있으면 그 방 중 내가 참여한 것만(남의 방 ID 는 무시).
-- ---------------------------------------------------------------------------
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

revoke all on function public.mark_property_inquiry_read(uuid, uuid, uuid[])
  from public, anon, authenticated;
revoke all on function public.property_inquiry_unread_counts(uuid, uuid[])
  from public, anon, authenticated;
grant execute on function public.mark_property_inquiry_read(uuid, uuid, uuid[]) to service_role;
grant execute on function public.property_inquiry_unread_counts(uuid, uuid[]) to service_role;

-- =============================================================================
-- SQL 검증 기준 (적용 전 격리 DB 에서 Codex 가 확인)
--  1. authenticated/anon 으로 property_inquiry_message_reads 의 SELECT·INSERT·UPDATE·DELETE 가 거부된다.
--  2. authenticated/anon 으로 두 함수 실행이 거부되고 service_role 만 성공한다. prosecdef=true, search_path 고정.
--  3. 정상 읽음: 상대가 보낸 메시지 3건 중 2건 읽음 → unread_count=1, marked=2.
--  4. 반복 요청: 같은 ids 재요청은 marked=0, 행이 늘지 않고 unread_count 불변(멱등).
--  5. 두 기기: 기기 A 가 m1, 기기 B 가 m2 를 읽으면 합쳐져 m1·m2 모두 읽음. 순서를 바꿔도 같은 결과.
--  6. 새 메시지: 읽은 뒤 상대가 새 메시지를 보내면 그 메시지만 미읽음으로 늘고 기존 읽음은 유지된다.
--  7. 자기 발신: 본인이 보낸 메시지 ID 로 읽음을 요청해도 행이 생기지 않고(marked=0) 미읽음에도 포함되지 않는다.
--  8. 페이지 경계: 메시지 120건(상대 발신) 중 최신 50건만 읽음 요청하면 unread_count=70(과거 페이지 자동 읽음 없음).
--  9. 권한: 참여자가 아닌 계정은 PI004. 다른 방의 메시지 ID·존재하지 않는 ID 가 섞이면 PI003 이고 아무 행도 저장되지 않는다.
--     빈 배열·null·101개 이상은 PI003.
-- 10. 집계: property_inquiry_unread_counts(user) 는 행이 아니라 단일 jsonb 1건이며(total = threads 합), 방이 1000개를 넘어도(예: 1500개 방) 모두 포함된다.
--     PostgREST max_rows=1000 설정에서도 total 과 threads 길이가 잘리지 않는다. 빈 결과는 {"total":0,"threads":[]}. 합계가 방 수·메시지 수(1000건 이상)와 무관하게 정확하다.
--     p_thread_ids 에 남의 방 ID 를 넣어도 결과에 나오지 않는다. 계정별 상태가 서로 섞이지 않는다(상대 계정의 읽음은 내 미읽음에 영향 없음).
-- 11. 메시지·방 삭제 시 읽음 행이 cascade 로 정리된다.
-- 12. 030·031 의 객체(테이블·함수·정책)가 변경되지 않는다.
-- =============================================================================
