-- 045: 홈 소식 숨김 기록과 출처별 마지막 성공 시각. 서버(service_role)만 읽고 쓴다.
--
-- 숨기기(SQL Editor): insert into public.home_update_hidden (key, note) values ('<원문 URL 또는 slug>', '사유');
--   뉴스는 원문 URL 로 넣으면 재수집해 slug 가 달라져도 다시 노출되지 않는다. 저장소의 수동 기사도 같다.
--   법령은 slug 로 넣는다. 다시 공개하려면 해당 행을 지운다.
create table if not exists public.home_update_hidden (
  key text primary key check (length(key) between 1 and 2000),
  note text,
  hidden_at timestamptz not null default now()
);

-- 수집·저장에 성공한 때만 갱신한다. 실패한 출처는 직전 값이 남는다.
create table if not exists public.home_update_source_status (
  source text primary key check (source ~ '^[a-z0-9-]{1,50}$'),
  last_success_at timestamptz not null
);

alter table public.home_update_hidden enable row level security;
alter table public.home_update_source_status enable row level security;
revoke all on public.home_update_hidden from public, anon, authenticated;
revoke all on public.home_update_source_status from public, anon, authenticated;
grant select, insert, update, delete on public.home_update_hidden to service_role;
grant select, insert, update, delete on public.home_update_source_status to service_role;

create or replace function public.record_home_update_success(source_key text, succeeded_at timestamptz)
returns void language sql set search_path = public, pg_temp as $$
  insert into public.home_update_source_status (source, last_success_at)
  values (source_key, succeeded_at)
  on conflict (source) do update
    set last_success_at = excluded.last_success_at
    where excluded.last_success_at > home_update_source_status.last_success_at;
$$;

revoke execute on function public.record_home_update_success(text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.record_home_update_success(text, timestamptz) to service_role;
