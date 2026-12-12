-- PLAN 25: 계정별 변경 힌트만 발행. 기존 메시지/링크/읽음 테이블의 직접 권한은 변경하지 않는다.
begin;
create table if not exists public.property_inquiry_signals (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 1,
  thread_id uuid,
  kind text not null check (kind in ('message','read','metadata'))
);
alter table public.property_inquiry_signals enable row level security;
revoke all on public.property_inquiry_signals from public, anon, authenticated;
grant select on public.property_inquiry_signals to authenticated;
grant all on public.property_inquiry_signals to service_role;
create policy inquiry_signal_own on public.property_inquiry_signals for select to authenticated
  using (user_id = (select auth.uid()));

-- 동일 트랜잭션에 신호도 기록한다. 같은 사용자에 대해 한 번만, 항상 일정한 잠금 순서.
create or replace function public.bump_property_inquiry_signals(p_threads uuid[], p_kind text, p_only uuid default null)
returns void language sql security definer set search_path = pg_catalog, public as $$
  insert into public.property_inquiry_signals as s (user_id, thread_id, kind)
  select participants.uid,
         case when count(distinct t.id)=1 then min(t.id::text)::uuid else null end,
         p_kind
  from public.property_inquiry_threads t
  cross join lateral (values (t.customer_owner_id), (t.property_owner_id)) as participants(uid)
  join auth.users u on u.id = participants.uid
  where t.id = any(p_threads) and (p_only is null or participants.uid=p_only)
  group by participants.uid
  order by participants.uid
  on conflict (user_id) do update set revision=s.revision+1, thread_id=excluded.thread_id, kind=excluded.kind;
$$;
revoke all on function public.bump_property_inquiry_signals(uuid[],text,uuid) from public, anon, authenticated;

-- transition table: 한 번에 여러 읽음 기록을 저장해도 계정별 1개 신호만 생성한다.
create or replace function public.inquiry_signal_inserted()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  perform public.bump_property_inquiry_signals(
    (select array_agg(distinct thread_id) from signal_rows),
    case when tg_table_name='property_inquiry_messages' then 'message' else 'read' end);
  return null;
end;
$$;
revoke all on function public.inquiry_signal_inserted() from public, anon, authenticated;
create trigger inquiry_signal_message after insert on public.property_inquiry_messages
  referencing new table as signal_rows for each statement execute function public.inquiry_signal_inserted();
create trigger inquiry_signal_read after insert on public.property_inquiry_message_reads
  referencing new table as signal_rows for each statement execute function public.inquiry_signal_inserted();

-- 숨김은 해당 사용자만 갱신한다. 신호에는 숨김 상태 자체도 담지 않는다.
create or replace function public.inquiry_signal_hidden()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  -- 숨김 해제는 최초 메시지와 같은 트랜잭션: 메시지 신호로 충분하다(잠금 순서 역전 방지).
  if new.hidden and (tg_op='INSERT' or old.hidden is distinct from new.hidden) then
    perform public.bump_property_inquiry_signals(array[new.thread_id], 'metadata', new.user_id);
  end if;
  return new;
end;
$$;
revoke all on function public.inquiry_signal_hidden() from public, anon, authenticated;
create trigger inquiry_signal_hide after insert or update on public.property_inquiry_thread_hides
  for each row execute function public.inquiry_signal_hidden();

-- 조회 성능: 기존 문의방과 연결된 등록 건만 찾는다.
create index if not exists inquiry_links_customer_signal_idx on public.property_inquiry_thread_links(customer_owner_id,customer_id);
create index if not exists inquiry_links_property_signal_idx on public.property_inquiry_thread_links(property_owner_id,property_id);
create or replace function public.inquiry_signal_record()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_owner uuid; v_id text; v_threads uuid[];
begin
  if tg_op='DELETE' then v_owner:=old.user_id; v_id:=old.id;
  else
    if old.payload is not distinct from new.payload and old.deleted_at is not distinct from new.deleted_at then return new; end if;
    v_owner:=new.user_id; v_id:=new.id;
  end if;
  if tg_table_name='customers' then
    select array_agg(l.thread_id) into v_threads from public.property_inquiry_thread_links l
    join public.property_inquiry_threads t on t.id=l.thread_id
    where l.customer_owner_id=v_owner and l.customer_id=v_id and t.last_message_id is not null and t.last_message_at>=now()-interval '30 days';
  else
    select array_agg(l.thread_id) into v_threads from public.property_inquiry_thread_links l
    join public.property_inquiry_threads t on t.id=l.thread_id
    where l.property_owner_id=v_owner and l.property_id=v_id and t.last_message_id is not null and t.last_message_at>=now()-interval '30 days';
  end if;
  -- 일반 비공개 편집 사실도 상대에게 알리지 않는다. 종료 상태가 바뀔 때만 양쪽 갱신.
  if tg_op='DELETE' or (old.deleted_at is null) is distinct from (new.deleted_at is null)
     or coalesce(old.payload->>'contractCompleted'='true',false) is distinct from coalesce(new.payload->>'contractCompleted'='true',false) then
    perform public.bump_property_inquiry_signals(v_threads,'metadata');
  else
    perform public.bump_property_inquiry_signals(v_threads,'metadata',v_owner);
  end if;
  return null;
end;
$$;
revoke all on function public.inquiry_signal_record() from public, anon, authenticated;
create trigger inquiry_signal_customer after update or delete on public.customers for each row execute function public.inquiry_signal_record();
create trigger inquiry_signal_property after update or delete on public.listed_properties for each row execute function public.inquiry_signal_record();

-- 상호/전화 공개 동의 변경: 기존 활성 대화의 양쪽에 변경 힌트만 전달.
create or replace function public.inquiry_signal_contact()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_owner uuid; v_threads uuid[];
begin
  if tg_table_name='profiles' then
    if old.shop_name is not distinct from new.shop_name and
       (old.phone is not distinct from new.phone or not exists (
         select 1 from public.profile_public_contacts c where c.user_id=new.id and c.consent
       )) then return new; end if;
    v_owner:=new.id;
  else
    if tg_op='DELETE' then
      if not old.consent then return null; end if;
      v_owner:=old.user_id;
    else
      if tg_op='INSERT' and not new.consent then return new; end if;
      if tg_op='UPDATE' and ((not old.consent and not new.consent) or
        (old.consent is not distinct from new.consent and old.consented_phone is not distinct from new.consented_phone)) then return new; end if;
      v_owner:=new.user_id;
    end if;
  end if;
  select array_agg(t.id) into v_threads from public.property_inquiry_threads t
  where (t.customer_owner_id=v_owner or t.property_owner_id=v_owner)
    and t.last_message_id is not null and t.last_message_at>=now()-interval '30 days';
  perform public.bump_property_inquiry_signals(v_threads,'metadata');
  return null;
end;
$$;
revoke all on function public.inquiry_signal_contact() from public, anon, authenticated;
create trigger inquiry_signal_profile after update of phone,shop_name on public.profiles for each row execute function public.inquiry_signal_contact();
create trigger inquiry_signal_consent after insert or update or delete on public.profile_public_contacts for each row execute function public.inquiry_signal_contact();

-- migration이 없는 환경은 클라이언트 probe 실패로 기존 polling 유지.
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='property_inquiry_signals') then
    alter publication supabase_realtime add table public.property_inquiry_signals;
  end if;
end $$;
commit;
